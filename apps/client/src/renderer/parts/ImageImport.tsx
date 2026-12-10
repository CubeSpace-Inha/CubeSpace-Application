import { useEffect, useId, useMemo, useRef, useState } from "react";
import { frameAt, type LedPic } from "@cubespace/protocol";
import {
  BASE_ADJUST,
  DEFAULT_PREFS,
  convertFrames,
  maxNewColors,
  sortImageFiles,
  IMAGE_ACCEPT,
  IMAGE_FORMATS,
  IMAGE_LIMITS,
  type FrameAdjust,
  type ImportPrefs,
  type Converted,
  type ImageFrame,
} from "../model/imageToPic";
import { isBlankPic } from "../model/picEdit";
import { gridFit, templateFrame } from "../model/ledTemplate";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { readImageFrames } from "./readImage";
import { LedIcon } from "./LedIcon";
import { ThinSlider } from "./ThinSlider";
import { ImportDrawer } from "./ImportDrawer";
import { Switch } from "./Switch";
import "./ImageImport.css";

type Batch = { frames: ImageFrame[]; failed: number; names: string[] };
const EMPTY: Batch = { frames: [], failed: 0, names: [] };

const emptyCells = Array<number>(64).fill(0);

// 도안(고른 장의 그림을 얹은 8 × 8 칸 그림)을 PNG로 내려받는다
function downloadTemplate(base: LedPic, frame: number) {
  const f = templateFrame(base, frame);
  const canvas = document.createElement("canvas");
  canvas.width = f.width;
  canvas.height = f.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const data = ctx.createImageData(f.width, f.height);
  data.data.set(f.rgba);
  ctx.putImageData(data, 0, 0);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cubespace-led-도안.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}
const limit = (v: number) => Math.min(1, Math.max(-1, v));
const settings = [
  ["zoom", "확대"],
  ["bright", "밝기"],
  ["contrast", "대비"],
  ["sat", "채도"],
] as const;
type Props = {
  base: LedPic;
  after: number;
  prefs: ImportPrefs;
  onPrefs: (p: ImportPrefs) => void;
  files: File[];
  onClose: () => void;
  onInsert: (r: { c: Converted; ms: number[]; cut: number; failed: number }) => void;
};

export function ImageImport({ base, after, prefs, onPrefs, files, onClose, onInsert }: Props) {
  const dialog = useRef<HTMLDialogElement>(null),
    fileInput = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const id = useId();
  useDialogFocus(dialog, onClose);
  useEffect(() => {
    const el = dialog.current!;
    if (el.showModal) el.showModal();
    else el.open = true;
    return () => el.close?.();
  }, []);
  const [selection, setSelection] = useState(files),
    [batch, setBatch] = useState(EMPTY);
  const [grid, setGrid] = useState(false),
    [dragging, setDragging] = useState(false);
  // 칸 그림(도안 · LED 화면 그림)이면 칸 범위에 맞춘 확대 · 위치. 칸 맞춤(cellwise)은 처음에 켜지고 끌 수 있다
  const [fit, setFit] = useState<ReturnType<typeof gridFit>>(null),
    [cellwise, setCellwise] = useState(false),
    [rejected, setRejected] = useState(0);
  // 그림을 다 읽은 뒤(비동기) 맞춘 확대 · 위치를 그때의 설정에 얹으려고 최신 설정을 쥔다
  const latest = useRef({ prefs, onPrefs });
  useEffect(() => {
    latest.current = { prefs, onPrefs };
  });
  const drag = useRef<{ clientX: number; clientY: number; x: number; y: number } | null>(null);
  useEffect(() => {
    let active = true;
    if (selection.length)
      void Promise.allSettled(selection.map((f) => readImageFrames(f))).then((results) => {
        if (!active) return;
        const frames: ImageFrame[] = [],
          names: string[] = [];
        results.forEach((r, i) => {
          if (r.status === "fulfilled" && r.value.length) {
            frames.push(...r.value);
            names.push(selection[i].name);
          }
        });
        setBatch({ frames, names, failed: results.length - names.length });
        const found = frames.length ? gridFit(frames[0]) : null;
        setFit(found);
        setCellwise(!!found);
        const { prefs: p, onPrefs: set } = latest.current;
        if (found) set({ ...p, all: { ...p.all, ...found } });
      });
    return () => {
      active = false;
    };
  }, [selection]);
  const [scope, setScope] = useState<number | "all">("all"),
    [own, setOwn] = useState<Record<number, Partial<FrameAdjust>>>({});
  const [open, setOpen] = useState(false),
    [play, setPlay] = useState(0);
  const select = (list: File[]) => {
    const next = sortImageFiles(list);
    setRejected(list.length - next.length);
    if (next.length) {
      setBatch(EMPTY);
      setOwn({});
      setScope("all");
      setOpen(false);
      setPlay(0);
      setSelection(next);
    }
  };
  const c = useMemo(() => convertFrames(batch.frames, prefs, own, base, cellwise), [batch, prefs, own, base, cellwise]);
  useEffect(() => {
    if (scope !== "all" || c.px.length < 2) return;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const timeline = {
      loop: true,
      palette: c.palette,
      frames: c.px.map((px, i) => ({ px, ms: batch.frames[i].ms || (isBlankPic(base) ? 100 : base.frames[after].ms) })),
    };
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      setPlay(0);
      if (!motion?.matches) {
        const begin = Date.now();
        timer = setInterval(() => setPlay(frameAt(timeline, Date.now() - begin)), 16);
      }
    };
    start();
    motion?.addEventListener?.("change", start);
    return () => {
      clearInterval(timer);
      motion?.removeEventListener?.("change", start);
    };
  }, [scope, c, batch, base, after]);
  const shown = scope === "all" ? Math.min(play, Math.max(0, c.px.length - 1)) : scope;
  // 움직이는 그림은 왼쪽 원본도 결과와 같은 장을 보인다
  const source = batch.frames[scope === "all" ? shown : scope],
    has = !!source,
    max = maxNewColors(base),
    blank = isBlankPic(base);
  const adjust = scope === "all" ? prefs.all : { ...prefs.all, ...own[scope] };
  const change = (patch: Partial<FrameAdjust>) => {
    if (scope === "all") onPrefs({ ...prefs, all: { ...prefs.all, ...patch } });
    else setOwn((last) => ({ ...last, [scope]: { ...last[scope], ...patch } }));
  };
  useEffect(() => {
    const el = canvas.current;
    if (!source || !el || typeof CanvasRenderingContext2D === "undefined") return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const data = ctx.createImageData(source.width, source.height);
    data.data.set(source.rgba);
    ctx.putImageData(data, 0, 0);
  }, [source]);
  const count = max ? Math.min(max, prefs.count ?? c.auto) : 0;
  return (
    <dialog
      className="importWrap"
      ref={dialog}
      aria-modal="true"
      aria-labelledby={id}
      onDragEnter={(e) => e.stopPropagation()}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="importCard">
        <header>
          <h1 id={id}>이미지 넣기</h1>
          <button aria-label="닫기" onClick={onClose}>
            <LedIcon name="close" size={14} />
          </button>
        </header>
        <div className="importBody">
          <section aria-label="미리보기" className="importPreview">
            <div className="importPair">
              <div
                className="importSource"
                data-empty={!has}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  select(Array.from(e.dataTransfer.files));
                }}
              >
                {source ? (
                  <>
                    <div
                      className="importPan"
                      tabIndex={0}
                      aria-label="담을 위치"
                      data-grid={grid || dragging}
                      data-dragging={dragging}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        drag.current = { clientX: e.clientX, clientY: e.clientY, x: adjust.x, y: adjust.y };
                        setDragging(true);
                      }}
                      onPointerMove={(e) => {
                        const start = drag.current;
                        if (start)
                          change({
                            x: limit(start.x + (e.clientX - start.clientX) / 150),
                            y: limit(start.y + (e.clientY - start.clientY) / 150),
                          });
                      }}
                      onLostPointerCapture={() => {
                        drag.current = null;
                        setDragging(false);
                      }}
                      onDoubleClick={() => change({ x: 0, y: 0 })}
                      onKeyDown={(e) => {
                        const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft"),
                          dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
                        if (dx || dy) {
                          e.preventDefault();
                          change({ x: limit(adjust.x + (dx * 2) / 150), y: limit(adjust.y + (dy * 2) / 150) });
                        }
                      }}
                    >
                      <canvas
                        ref={canvas}
                        width={source.width}
                        height={source.height}
                        style={{
                          transform: `translate(${adjust.x * 150}px,${adjust.y * 150}px) scale(${adjust.zoom / 100})`,
                        }}
                      />
                    </div>
                    <button
                      className="importGridBtn"
                      aria-label="격자"
                      aria-pressed={grid}
                      onClick={() => setGrid(!grid)}
                    >
                      <LedIcon name="grid" size={13} />
                    </button>
                  </>
                ) : (
                  <>
                    <LedIcon name="sourceImage" size={20} />
                    <button className="importPick" onClick={() => fileInput.current?.click()}>
                      파일 고르기
                    </button>
                    <small className="importLimit" title={IMAGE_LIMITS}>
                      {IMAGE_FORMATS}
                    </small>
                  </>
                )}
                <input
                  ref={fileInput}
                  type="file"
                  hidden
                  accept={IMAGE_ACCEPT}
                  multiple
                  data-testid="led-file"
                  onChange={(e) => {
                    select(Array.from(e.target.files ?? []));
                    e.target.value = "";
                  }}
                />
              </div>
              <LedIcon name="arrowRight" size={14} />
              <div className="importResult" role="img" aria-label="8 × 8 결과">
                {(c.px[shown] ?? emptyCells).map((v, i) => (
                  <i
                    key={i}
                    style={v ? { background: c.palette[v - 1], boxShadow: `0 0 5px ${c.palette[v - 1]}` } : undefined}
                  />
                ))}
              </div>
            </div>
            {has ? (
              <div className="importInfo">
                <span>
                  {batch.names[0]}
                  {batch.names.length > 1 && ` 외 ${batch.names.length - 1}개`}
                </span>
                <b>{batch.frames.length > 1 ? `${c.px.length}장` : `${c.added}색`}</b>
                {cellwise && <small>칸 맞춤으로 읽어요</small>}
              </div>
            ) : (
              batch.failed > 0 && <p role="alert">이미지를 읽지 못했어요</p>
            )}
            {rejected > 0 && (
              <p role="alert" className="importReject">
                {rejected}개는 넣을 수 없어요 ({IMAGE_FORMATS}, 10 MB 이하)
              </p>
            )}
          </section>
          <section aria-label="조절" className="importAdjust">
            <div className="importSliders" data-empty={!has}>
              <ThinSlider
                id={id + "count"}
                label="색 수"
                min={1}
                max={Math.max(1, max)}
                value={Math.max(1, count)}
                display={prefs.count === null ? "자동" : String(count)}
                changed={prefs.count !== null}
                disabled={!has || scope !== "all" || (!blank && prefs.keepColors) || !max}
                onChange={(count) => onPrefs({ ...prefs, count })}
                onReset={() => onPrefs({ ...prefs, count: null })}
              />
              {settings.map(([key, label]) => {
                const zoom = key === "zoom",
                  v = adjust[key];
                return (
                  <ThinSlider
                    key={key}
                    id={id + key}
                    label={label}
                    min={zoom ? 100 : -50}
                    max={zoom ? 300 : 50}
                    step={zoom ? 5 : 1}
                    value={v}
                    display={
                      zoom
                        ? Math.round(v) + "%"
                        : v < 0
                          ? "−" + Math.abs(Math.round(v))
                          : v > 0
                            ? "+" + Math.round(v)
                            : "0"
                    }
                    changed={v !== BASE_ADJUST[key]}
                    disabled={!has}
                    onChange={(n) => change({ [key]: n })}
                    onReset={() => change({ [key]: BASE_ADJUST[key] })}
                  />
                );
              })}
            </div>
            <div className="importSwitches" data-empty={!has}>
              {(
                [
                  ["removeBg", "배경 지우기"],
                  ["keepColors", "지금 색만"],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <Switch
                    label={label}
                    checked={prefs[key] && !(key === "keepColors" && blank)}
                    disabled={!has || (key === "keepColors" && blank) || (key === "removeBg" && cellwise)}
                    onChange={(on) => onPrefs({ ...prefs, [key]: on })}
                  />
                </label>
              ))}
              <label title="칸마다 가운데 색만 읽어요. 어긋나면 격자를 켜고 확대 · 위치로 맞춰요">
                칸 맞춤
                <Switch label="칸 맞춤" checked={cellwise} disabled={!has} onChange={setCellwise} />
              </label>
            </div>
            <footer>
              <button
                className="importTemplate"
                title="8 × 8 칸 도안(PNG)을 내려받아 그 위에 그린 GIF를 올리면 칸 그대로 읽어요"
                onClick={() => downloadTemplate(base, isBlankPic(base) ? 0 : Math.min(after, base.frames.length - 1))}
              >
                도안 받기
              </button>
              <button
                disabled={!has}
                onClick={() => {
                  onPrefs(fit ? { ...DEFAULT_PREFS, all: { ...BASE_ADJUST, ...fit } } : DEFAULT_PREFS);
                  setCellwise(!!fit);
                  setOwn({});
                }}
              >
                처음대로
              </button>
              <button onClick={onClose}>취소</button>
              <button
                disabled={!has}
                onClick={() =>
                  onInsert({
                    c,
                    ms: batch.frames.map((f) => f.ms),
                    cut: batch.frames.length - c.px.length,
                    failed: batch.failed,
                  })
                }
              >
                넣기
              </button>
            </footer>
          </section>
        </div>
      </div>
      {c.px.length > 1 && (
        <ImportDrawer
          c={c}
          scope={scope}
          shown={shown}
          own={own}
          open={open}
          onToggle={() => setOpen(!open)}
          onPick={setScope}
          onAll={() => {
            setPlay(0);
            setScope("all");
          }}
        />
      )}
    </dialog>
  );
}
