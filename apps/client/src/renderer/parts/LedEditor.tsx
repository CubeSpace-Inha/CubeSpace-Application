import { LedPalette } from "./LedPalette";
import { emptyHistory, record, undo, redo, type History } from "../model/history";
import { LedTools, type Tool } from "./LedTools";
import { LedActions, onMac } from "./LedActions";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  type Ref,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { checkPic, frameAt, type LedPic } from "@cubespace/protocol";
import {
  addPaletteColor,
  blankPic,
  pushRecent,
  fill,
  mirrorOf,
  compactPic,
  usedColors,
  paintCells,
  prevFrameIndex,
  removeColor,
  setColor,
} from "../model/picEdit";
import {
  importNote,
  insertConverted,
  type ImportPrefs,
  DEFAULT_PREFS,
  sortImageFiles,
  IMAGE_LIMIT_NOTE,
} from "../model/imageToPic";
import { ImageImport } from "./ImageImport";
export type EditorMemo = { onion: boolean; recent: string[]; importPrefs: ImportPrefs };
export const DEFAULT_MEMO: EditorMemo = { onion: false, recent: [], importPrefs: DEFAULT_PREFS };
import { LedFrames } from "./LedFrames";
import "./LedEditor.css";

const TICK_MS = 40;
const GHOST_ALPHA = "4D"; // 30% 불투명

const DARK_NOTE = "큐브에서는 더 어둡게 보여요";

export type LedDraft = { saving: boolean; dirty: boolean; value: LedPic | null };
type Position = { pic: LedPic; frame: number; reset: boolean; color: number };
type State = Position & { note: string; hist: History<Position>; group: symbol | null };
const fresh = (initial: LedPic | null): State => ({
  pic: initial ?? blankPic(),
  frame: 0,
  reset: false,
  color: 0,
  note: "",
  hist: emptyHistory(),
  group: null,
});
const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

export function LedEditor({
  initial,
  defaultPic: defaultDrawing = null,
  draftRef,
  saveLabel = "저장",
  onSave,
  onReset,
  memo: outerMemo,
  onMemo,
  layout = "compact",
  head,
  status,
  factoryScene,
  renderPreview,
}: {
  initial: LedPic | null;
  defaultPic?: LedPic | null;
  draftRef?: Ref<LedDraft>;
  layout?: "compact" | "screen";
  head?: ReactNode;
  status?: ReactNode;
  factoryScene?: { animation: LedPic; timingNote?: string } | null;
  renderPreview?: (pic: LedPic, frame: number) => ReactNode;
  saveLabel?: string; // 둘레에 다른 저장 단추가 있으면 헷갈리지 않게 이름을 바꾼다
  onSave: (p: LedPic) => void | Promise<void>;
  onReset?: () => void | Promise<void>;
  memo?: EditorMemo;
  onMemo?: (m: EditorMemo) => void;
}) {
  const defaultPic = factoryScene?.animation ?? defaultDrawing;
  const base = initial ?? defaultPic;
  const [st, setSt] = useState(() => fresh(base));
  const [tool, setTool] = useState<Tool>("pen"),
    [mirror, setMirror] = useState(false),
    [alt, setAlt] = useState(false);
  const stroke = useRef<symbol | null>(null),
    root = useRef<HTMLDivElement>(null);
  const activeTool = alt ? "pick" : tool;
  const key = useMemo(() => JSON.stringify([initial !== null, base]), [initial, base]);
  const [seen, setSeen] = useState(key);
  const [files, setFiles] = useState<File[] | null>(null);
  const [play, setPlay] = useState<number | null>(null); // 재생 중인 장. null이면 재생 아님
  const [localMemo, setLocalMemo] = useState(DEFAULT_MEMO);
  const memo = outerMemo ?? localMemo;
  const setMemo = onMemo ?? setLocalMemo;
  const onion = memo.onion;
  const playing = play !== null;
  const [factoryFrame, setFactoryFrame] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [colorHint, setColorHint] = useState(0);
  useEffect(() => {
    if (!colorHint) return;
    const timer = window.setTimeout(() => setColorHint(0), 1400);
    return () => window.clearTimeout(timer);
  }, [colorHint]);
  const [focusCell, setFocusCell] = useState(0);
  const [dragging, setDragging] = useState(false);
  // 그림의 내용이 바뀌면 안쪽 상태를 새로 시작한다(렌더 중 조정이라 effect가 필요 없다). 같은 내용의 새 객체
  // (스냅샷이 올 때마다 새로 오는 값)는 칠하던 것을 지우지 않는다. 대상이 바뀌면 부르는 쪽 key로 새로 연다
  if (key !== seen) {
    setSeen(key);
    setColorHint(0);
    setSaveError(false);
    setFactoryFrame(null);
    setTool("pen");
    setAlt(false);
    setFiles(null);
    setSt(fresh(base));
    setPlay(null);
  }

  const { pic: draftPic, color } = st;
  const validDraft = useMemo(() => checkPic(draftPic), [draftPic]);
  const comparing = factoryFrame !== null && !!factoryScene;
  const pic = comparing ? factoryScene.animation : draftPic;
  const frame = comparing ? factoryFrame : st.frame;
  const readOnly = comparing || !validDraft;
  const setFrame = useCallback(
    (i: number) => {
      setPlay(null);
      if (comparing) setFactoryFrame(i);
      else setSt((s) => ({ ...s, frame: i }));
    },
    [comparing],
  );
  const shown = play ?? frame;
  const f = pic.frames[shown];

  // 재생: 시작 뒤 지난 시간으로 장을 고른다(타이머가 늦어도 시간이 어긋나지 않게 Date.now 차이를 쓴다)
  useEffect(() => {
    if (!playing) return;
    const start = Date.now();
    const total = pic.frames.reduce((n, fr) => n + fr.ms, 0);
    const id = setInterval(() => {
      const elapsed = Date.now() - start;
      if (!pic.loop && elapsed >= total) {
        setFrame(pic.frames.length - 1);
      } else setPlay(frameAt(pic, elapsed));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [playing, pic, setFrame]);

  // 빠른 끌기에서 렌더 전에 여러 번 불려도 앞 칸이 지워지지 않게 늘 최신 상태에서 이어 만든다
  const update = (
    fn: (p: LedPic) => LedPic,
    pick?: (next: LedPic) => Partial<Pick<State, "frame" | "color" | "note">>,
    group: symbol | null = null,
  ) => {
    setFactoryFrame(null);
    setPlay(null); // 편집하면 재생을 멈춘다(칠하기는 재생 중 막혀 여기 오지 않는다)
    setSt((s) => {
      const next = fn(s.pic);
      const sel = { frame: s.frame, color: s.color, ...pick?.(next) };
      if (next === s.pic) return s;
      return {
        hist:
          group && group === s.group
            ? s.hist
            : record(s.hist, { pic: s.pic, frame: s.frame, reset: s.reset, color: s.color }),
        group,
        reset: false,
        pic: next,
        frame: Math.min(sel.frame, next.frames.length - 1),
        color: Math.min(sel.color, next.palette.length),
        note: sel.note ?? "",
      };
    });
  };
  const rememberColor = useCallback(
    (hex: string) => {
      if (memo.recent[0] !== hex.toUpperCase()) setMemo({ ...memo, recent: pushRecent(memo.recent, hex) });
    },
    [memo, setMemo],
  );
  const setPicked = useCallback(
    (c: number) => {
      setColorHint(0);
      setSt((s) => ({ ...s, color: c }));
      rememberColor(pic.palette[c - 1]);
    },
    [pic.palette, rememberColor],
  );
  const screenPick = useRef<AbortController | null>(null);
  useEffect(() => () => screenPick.current?.abort(), [key, pic]);
  const pickColor = (hex: string) => {
    const next = addPaletteColor(pic, hex);
    if (next.index < 0) {
      setSt((s) => ({ ...s, note: "15색을 모두 사용 중이에요. 새 색을 쓰려면 기존 색을 하나 빼세요." }));
      return;
    }
    setColorHint(0);
    if (next.pic === pic) setPicked(next.index);
    else {
      update(
        () => next.pic,
        () => ({ color: next.index }),
      );
      rememberColor(hex);
    }
    setTool("pen");
  };
  const chooseTool = async (next: Tool) => {
    screenPick.current?.abort();
    if (next !== "pick") {
      setTool(next);
      return;
    }
    const { EyeDropper } = window as Window & {
      EyeDropper?: new () => { open: (options: { signal: AbortSignal }) => Promise<{ sRGBHex: string }> };
    };
    const gridPicker = () => {
      setTool("pick");
      setSt((s) => ({ ...s, note: "화면 색 선택기를 사용할 수 없어요. 편집판에서 색을 고르세요." }));
    };
    if (!EyeDropper) {
      gridPicker();
      return;
    }
    const request = new AbortController();
    screenPick.current = request;
    setPlay(null);
    setTool("pick");
    try {
      const { sRGBHex } = await new EyeDropper().open({ signal: request.signal });
      if (!request.signal.aborted) {
        setTool(tool);
        pickColor(sRGBHex.toUpperCase());
      }
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof DOMException && error.name === "AbortError") setTool(tool);
      else gridPicker();
    } finally {
      if (screenPick.current === request) screenPick.current = null;
    }
  };
  const edited = useMemo(() => (validDraft ? compactPic(draftPic) : null), [draftPic, validDraft]);
  const dirty = useMemo(() => {
    if (st.reset) return initial !== null;
    return draftPic !== base && JSON.stringify(edited) !== JSON.stringify(compactPic(base ?? blankPic()));
  }, [base, draftPic, edited, initial, st.reset]);
  const usesFactory = st.reset || (!initial && !dirty);
  const canSave = !(factoryScene && !dirty && (!initial || comparing));
  const value = st.reset || (!initial && defaultPic && !dirty) ? null : edited;
  useImperativeHandle(draftRef, () => ({ dirty, value, saving }), [dirty, value, saving]);
  const travel = (forward: boolean) => {
    setPlay(null);
    setSt((s) => {
      const step = (forward ? redo : undo)(s.hist, { pic: s.pic, frame: s.frame, reset: s.reset, color: s.color });
      return step
        ? {
            ...s,
            ...step.value,
            hist: step.h,
            note: "",
            group: null,
          }
        : s;
    });
  };
  const draw = (i: number, group: symbol | null) => {
    if (playing || readOnly) return;
    if (activeTool === "pick") {
      const v = f.px[i];
      if (v) setPicked(v);
      if (!alt) setTool(v ? "pen" : "erase");
      return;
    }
    if (activeTool !== "erase") {
      if (!color) {
        stroke.current = null;
        setColorHint((n) => n + 1);
        return;
      }
      rememberColor(pic.palette[color - 1]);
    }
    if (activeTool === "fill") {
      update((p) => fill(p, frame, i, color));
      return;
    }
    update(
      (p) => paintCells(p, frame, mirror ? [i, mirrorOf(i)] : [i], activeTool === "erase" ? 0 : color),
      undefined,
      group,
    );
  };
  useEffect(() => {
    const release = () => {
      stroke.current = null;
    };
    const blur = () => {
      release();
      setAlt(false);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Alt") setAlt(false);
    };
    window.addEventListener("mouseup", release);
    window.addEventListener("blur", blur);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("mouseup", release);
      window.removeEventListener("blur", blur);
      window.removeEventListener("keyup", up);
    };
  }, []);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        saving ||
        e.defaultPrevented ||
        e.isComposing ||
        (e.target instanceof Element && e.target.closest("dialog")) ||
        files ||
        root.current?.querySelector('[role="dialog"],dialog[open]')
      )
        return;
      if (e.target instanceof Element && e.target.closest("input,textarea,select,[contenteditable=true]")) return;
      const k = e.key.toLowerCase();
      if (!comparing && k === "z" && (onMac() ? e.metaKey : e.ctrlKey) && !e.altKey) {
        e.preventDefault();
        travel(e.shiftKey);
        return;
      }
      if (readOnly) return;
      if (k === "alt") {
        setAlt(true);
        return;
      }
      if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const keys: Record<string, Tool> = { b: "pen", e: "erase", g: "fill", i: "pick" };
      if (keys[k]) {
        if (!e.repeat) void chooseTool(keys[k]);
      } else if (k === "m") {
        if (!e.repeat) setMirror((m) => !m);
      } else if (/^[1-9]$/.test(k)) {
        const number = usedColors(pic)[Number(k) - 1];
        if (!number) return;
        setPicked(number);
        if (tool === "erase" || tool === "pick") setTool("pen");
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  });
  const openImport = (files: File[]) => {
    setPlay(null);
    setSt((s) => ({ ...s, note: "" }));
    setFiles(files);
  };
  const dropFiles = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragging(false);
    if (readOnly) return;
    const dropped = sortImageFiles(Array.from(e.dataTransfer.files));
    if (dropped.length) openImport(dropped);
    else if (e.dataTransfer.files.length) setSt((s) => ({ ...s, note: IMAGE_LIMIT_NOTE }));
  };

  const setOnion = (on: boolean) => setMemo({ ...memo, onion: on });
  const ghostFrom = onion && !playing ? prevFrameIndex(pic, frame) : -1;
  const ghost = ghostFrom >= 0 ? pic.frames[ghostFrom].px : null;
  const ghostDrawn = !!ghost && ghost.some((g, i) => g > 0 && f.px[i] === 0);

  return (
    <div
      className="ledEd"
      ref={root}
      data-layout={layout}
      aria-busy={saving || undefined}
      inert={saving}
      onDragEnter={(e) => !readOnly && hasFiles(e) && setDragging(true)}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (!readOnly) setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
      onDrop={dropFiles}
    >
      {dragging && (
        <div className="ledDrop">
          <p>놓으면 이미지가 파일 이름 순서대로 장이 돼요</p>
        </div>
      )}
      <LedActions
        head={head}
        canUndo={!comparing && !!st.hist.past.length}
        canRedo={!comparing && !!st.hist.future.length}
        onUndo={() => travel(false)}
        onRedo={() => travel(true)}
        dirty={dirty}
        canReset={!comparing && !!onReset && !st.reset && (initial !== null || dirty)}
        onReset={() => {
          setPlay(null);
          setSt((s) => ({
            ...fresh(defaultPic),
            reset: true,
            hist: record(s.hist, { pic: s.pic, frame: s.frame, reset: s.reset, color: s.color }),
          }));
        }}
        canSave={canSave}
        saveLabel={saveLabel}
        saving={saving}
        saveError={saveError}
        onSave={async () => {
          if (saving || !canSave) return;
          setPlay(null);
          setSaveError(false);
          try {
            const result = value === null ? onReset?.() : onSave(value);
            if (result) {
              setSaving(true);
              await result;
            }
            setSt((s) => ({ ...s, hist: emptyHistory(), group: null }));
          } catch {
            setSaveError(true);
          } finally {
            setSaving(false);
          }
        }}
      />
      <div className="ledBench">
        {status && (
          <aside className="ledPreviewCard" aria-label="큐브 미리보기">
            {renderPreview?.(pic, shown)}
            {factoryScene && (usesFactory || comparing) && pic.frames.length > 1 && (
              <button className="ledReplay" type="button" onClick={() => setPlay(playing ? null : 0)}>
                {playing ? "기본 표정 멈춤" : "기본 표정 재생"}
              </button>
            )}
            {factoryScene && !usesFactory && (
              <button
                className="ledReplay"
                type="button"
                onClick={() => {
                  setPlay(null);
                  setFactoryFrame(comparing ? null : 0);
                }}
              >
                {comparing ? "편집 그림 보기" : "기본 표정 보기"}
              </button>
            )}
            {status}
          </aside>
        )}
        {!readOnly && (
          <LedTools
            tool={activeTool}
            mirror={mirror}
            onTool={(next) => void chooseTool(next)}
            onMirror={() => setMirror(!mirror)}
          />
        )}
        <div className="ledStage">
          <div className="ledGrid" role="group" aria-label="8 × 8 칠하는 판" data-playing={playing ? "" : undefined}>
            {f.px.map((v, i) => (
              <button
                key={i}
                type="button"
                className="ledCell"
                aria-disabled={readOnly || undefined}
                tabIndex={i === focusCell ? 0 : -1}
                onFocus={() => setFocusCell(i)}
                onKeyDown={(e) => {
                  const col = i % 8;
                  let next: number;
                  switch (e.key) {
                    case "ArrowLeft":
                      next = col > 0 ? i - 1 : i;
                      break;
                    case "ArrowRight":
                      next = col < 7 ? i + 1 : i;
                      break;
                    case "ArrowUp":
                      next = Math.max(col, i - 8);
                      break;
                    case "ArrowDown":
                      next = Math.min(56 + col, i + 8);
                      break;
                    default:
                      return;
                  }
                  e.preventDefault();
                  (e.currentTarget.parentElement?.children[next] as HTMLButtonElement)?.focus();
                }}
                aria-label={`${Math.floor(i / 8) + 1}행 ${(i % 8) + 1}열`}
                data-ghost={ghost && v === 0 && ghost[i] > 0 ? "" : undefined}
                style={{
                  boxShadow: v !== 0 ? `0 0 ${layout === "screen" ? 9 : 8}px ${pic.palette[v - 1]}` : undefined,
                  background:
                    v !== 0
                      ? pic.palette[v - 1]
                      : ghost && ghost[i] > 0
                        ? pic.palette[ghost[i] - 1] + GHOST_ALPHA // 화면 표시뿐, 저장 그림에는 넣지 않는다
                        : undefined,
                }}
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  stroke.current = activeTool === "pen" || activeTool === "erase" ? Symbol() : null;
                  draw(i, stroke.current);
                }}
                onMouseEnter={(e) => {
                  if (e.buttons === 1 && stroke.current && (activeTool === "pen" || activeTool === "erase"))
                    draw(i, stroke.current);
                }}
                onClick={(e) => {
                  if (e.detail === 0) draw(i, null);
                }}
              />
            ))}
          </div>
          <span className="ledCaption">
            {playing && (
              <span>
                재생 중 · {play + 1} / {pic.frames.length}장 ·{" "}
              </span>
            )}
            {ghostDrawn && <span>흐린 칸은 {ghostFrom + 1}장 · </span>}
            <span>{DARK_NOTE}</span>
          </span>
          {!comparing && st.note && (
            <p className="ledNote" data-result role="status">
              {st.note}
            </p>
          )}
        </div>

        {readOnly ? (
          <section className="ledPalette ledOriginal" aria-label="원본 팔레트">
            <strong>원본 {pic.palette.length}색</strong>
            <div className="ledOriginalColors">
              {pic.palette.map((hex) => (
                <i key={hex} title={hex} style={{ background: hex }} />
              ))}
            </div>
            {!comparing && (
              <>
                <p>사용자 그림은 최대 16장, 15색까지 저장할 수 있어요.</p>
                <button
                  className="ledReplay"
                  type="button"
                  onClick={() => update(blankPic, () => ({ frame: 0, color: 0 }))}
                >
                  새 그림 그리기
                </button>
              </>
            )}
          </section>
        ) : (
          <LedPalette
            pic={pic}
            color={color}
            colorHint={colorHint}
            erasing={activeTool === "erase"}
            recent={memo.recent}
            onPick={(n) => {
              setPicked(n);
              setTool("pen");
            }}
            onChange={(index, hex) => {
              if (hex.toUpperCase() === pic.palette[index - 1].toUpperCase()) return;
              update((p) => setColor(p, index - 1, hex));
              rememberColor(hex);
            }}
            onRemove={() =>
              update(
                (p) => removeColor(p, color - 1),
                (next) => ({ color: usedColors(next)[0] ?? 0 }),
              )
            }
            onAdd={pickColor}
          />
        )}
      </div>
      <LedFrames
        timingNote={usesFactory || comparing ? factoryScene?.timingNote : undefined}
        readOnly={readOnly}
        pic={pic}
        frame={frame}
        playing={play ?? undefined}
        onPick={setFrame}
        onEdit={(fn, to) => update(fn, to === undefined ? undefined : () => ({ frame: to }))}
        onPlay={() => setPlay(playing ? null : 0)}
        canPlay={pic.frames.length > 1}
        onion={onion}
        onOnion={setOnion}
        onAddImage={() => openImport([])}
      />
      {files && (
        <ImageImport
          after={frame}
          files={files}
          base={pic}
          prefs={memo.importPrefs}
          onPrefs={(importPrefs) => setMemo({ ...memo, importPrefs })}
          onClose={() => setFiles(null)}
          onInsert={({ c, cut, ms, failed }) => {
            const r = insertConverted(pic, frame, c, ms, cut);
            update(
              () => r.pic,
              () => ({ frame: r.added ? r.first : frame, note: importNote(r, failed) }),
            );
            if (!r.added) setSt((s) => ({ ...s, note: importNote(r, failed) }));
            setFiles(null);
          }}
        />
      )}
    </div>
  );
}
