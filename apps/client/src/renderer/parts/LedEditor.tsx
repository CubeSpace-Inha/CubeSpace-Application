import { useEffect, useRef, useState } from "react";
import { frameAt, type LedPic } from "@cubespace/protocol";
import { addColor, blankPic, nextColor, paint, prevFrameIndex, removeColor, setColor } from "../model/picEdit";
import { importNote, insertConverted, convertFrames, DEFAULT_PREFS, sortImageFiles } from "../model/imageToPic";
import { readImageFrames } from "./readImage";
import { LedFrames } from "./LedFrames";
import { LedIcon } from "./LedIcon";
import "./LedEditor.css";

const TICK_MS = 40;
const GHOST_ALPHA = "4D"; // 30% 불투명
const ONION_TITLE = "앞 장을 흐리게 겹쳐 보여요. 반복이 켜져 있으면 1장에서는 마지막 장을 보여요.";
const DARK_NOTE = "큐브에서는 더 어둡게 보여요";

type State = { pic: LedPic; frame: number; color: number; note: string }; // color 0 = 지우개, note = 이미지 넣기 결과 글
const fresh = (initial: LedPic | null): State => ({ pic: initial ?? blankPic(), frame: 0, color: 1, note: "" });
const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

export function LedEditor({
  initial,
  saveLabel = "저장",
  onSave,
  onReset,
  onion: onionProp,
  onOnionChange,
}: {
  initial: LedPic | null;
  saveLabel?: string; // 둘레에 다른 저장 단추가 있으면 헷갈리지 않게 이름을 바꾼다
  onSave: (p: LedPic) => void;
  onReset?: () => void;
  onion?: boolean; // 주면 부르는 쪽이 값을 쥔다(항목을 바꿔도 유지). 안 주면 편집기 안 상태
  onOnionChange?: (on: boolean) => void;
}) {
  const [st, setSt] = useState(() => fresh(initial));
  const key = JSON.stringify(initial);
  const [seen, setSeen] = useState(key);
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [play, setPlay] = useState<number | null>(null); // 재생 중인 장. null이면 재생 아님
  const [onionOwn, setOnionOwn] = useState(false);
  const onion = onionProp ?? onionOwn;
  const playing = play !== null;
  const [dragging, setDragging] = useState(false);
  const gen = useRef(0); // 편집기가 새로 시작할 때마다 올린다. 읽는 사이 바뀌었으면 결과를 버린다
  useEffect(() => {
    gen.current++;
  }, [key]);

  // 그림의 내용이 바뀌면 안쪽 상태를 새로 시작한다(렌더 중 조정이라 effect가 필요 없다). 같은 내용의 새 객체
  // (스냅샷이 올 때마다 새로 오는 값)는 칠하던 것을 지우지 않는다. 대상이 바뀌면 부르는 쪽 key로 새로 연다
  if (key !== seen) {
    setSeen(key);
    setErr("");
    setSt(fresh(initial));
    setPlay(null);
  }

  const { pic, frame, color } = st;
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
        setSt((s) => ({ ...s, frame: pic.frames.length - 1 }));
        setPlay(null);
      } else setPlay(frameAt(pic, elapsed));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [playing, pic]);

  // 빠른 끌기에서 렌더 전에 여러 번 불려도 앞 칸이 지워지지 않게 늘 최신 상태에서 이어 만든다
  const update = (fn: (p: LedPic) => LedPic, pick?: (next: LedPic) => Partial<Pick<State, "frame" | "color">>) => {
    setPlay(null); // 편집하면 재생을 멈춘다(칠하기는 재생 중 막혀 여기 오지 않는다)
    setErr("");
    setSt((s) => {
      const next = fn(s.pic);
      const sel = { frame: s.frame, color: s.color, ...pick?.(next) };
      return {
        pic: next,
        frame: Math.min(sel.frame, next.frames.length - 1),
        color: Math.min(sel.color, next.palette.length),
        note: "",
      };
    });
  };
  const setFrame = (i: number) => {
    setPlay(null);
    setSt((s) => ({ ...s, frame: i }));
  };
  const setPicked = (c: number) => setSt((s) => ({ ...s, color: c }));
  const dirty = JSON.stringify(pic) !== JSON.stringify(fresh(initial).pic);
  const paintCell = (i: number) => !playing && update((p) => paint(p, frame, i, color));

  const importFiles = (list: File[]) => {
    const files = sortImageFiles(list);
    if (!files.length) return;
    const at = frame;
    const g = gen.current;
    setErr("");
    setSt((s) => ({ ...s, note: "" })); // 새 결과가 나오기 전에 앞의 성공 줄을 치운다
    void Promise.allSettled(files.map((file) => readImageFrames(file))).then((rs) => {
      if (gen.current !== g) return;
      const read = rs.flatMap((r) => (r.status === "fulfilled" && r.value.length ? [r.value] : []));
      const frames = read.flat();
      if (!frames.length) return setErr("이미지를 읽지 못했어요");
      setPlay(null);
      setSt((s) => {
        const c = convertFrames(frames, DEFAULT_PREFS, {}, s.pic);
        const r = insertConverted(
          s.pic,
          Math.min(at, s.pic.frames.length - 1),
          c,
          frames.map((f) => f.ms),
          frames.length - c.px.length,
        );
        return {
          ...s,
          pic: r.pic,
          frame: r.added > 0 ? r.first : s.frame,
          color: Math.min(s.color, r.pic.palette.length), // 빈 그림을 바꾸면 팔레트가 줄 수 있다
          note: importNote(r, rs.length - read.length),
        };
      });
    });
  };
  const dropFiles = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragging(false);
    importFiles(Array.from(e.dataTransfer.files));
  };

  const setOnion = (on: boolean) => (onOnionChange ? onOnionChange(on) : setOnionOwn(on));
  const ghostFrom = onion && !playing ? prevFrameIndex(pic, frame) : -1;
  const ghost = ghostFrom >= 0 ? pic.frames[ghostFrom].px : null;
  const ghostDrawn = !!ghost && ghost.some((g, i) => g > 0 && f.px[i] === 0);

  return (
    <div
      className="ledEd"
      onDragEnter={(e) => hasFiles(e) && setDragging(true)}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
      onDrop={dropFiles}
    >
      {dragging && (
        <div className="ledDrop">
          <p>놓으면 이미지가 파일 이름 순서대로 장이 돼요</p>
        </div>
      )}
      <div className="ledStage">
        <div className="ledGrid" data-playing={playing ? "" : undefined}>
          {f.px.map((v, i) => (
            <button
              key={i}
              type="button"
              className="ledCell"
              aria-label={`${Math.floor(i / 8) + 1}행 ${(i % 8) + 1}열`}
              data-ghost={ghost && v === 0 && ghost[i] > 0 ? "" : undefined}
              style={{
                boxShadow: v !== 0 ? `0 0 8px ${pic.palette[v - 1]}` : undefined,
                background:
                  v !== 0
                    ? pic.palette[v - 1]
                    : ghost && ghost[i] > 0
                      ? pic.palette[ghost[i] - 1] + GHOST_ALPHA // 화면 표시뿐, 저장 그림에는 넣지 않는다
                      : undefined,
              }}
              onMouseDown={() => paintCell(i)}
              onMouseEnter={(e) => e.buttons === 1 && paintCell(i)}
              onClick={() => paintCell(i)}
            />
          ))}
        </div>
        <div className="ledPlay">
          <button
            type="button"
            className="ledPill"
            aria-pressed={playing}
            disabled={!playing && pic.frames.length < 2}
            onClick={() => setPlay(playing ? null : 0)}
          >
            <LedIcon name={playing ? "stop" : "play"} size={14} />
            {playing ? "멈춤" : "재생"}
          </button>
          <button
            type="button"
            className="ledPill"
            aria-pressed={onion}
            title={ONION_TITLE}
            onClick={() => setOnion(!onion)}
          >
            <LedIcon name="onion" size={15} />앞 장 흐리게
          </button>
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
      </div>

      <section className="ledColors" aria-label="색">
        <div className="ledHead">
          <b>색</b>
          <span>{pic.palette.length} / 15</span>
        </div>
        <div className="ledSwatches">
          <button
            type="button"
            className="ledTool"
            aria-label="지우개"
            aria-pressed={color === 0}
            onClick={() => setPicked(0)}
          >
            <LedIcon name="eraser" size={15} />
          </button>
          {pic.palette.map((c, i) => (
            <button
              key={i}
              type="button"
              className="ledSwatch"
              aria-label={`색 ${i + 1}`}
              aria-pressed={color === i + 1}
              style={{ background: c }}
              onClick={() => setPicked(i + 1)}
            />
          ))}
          <button
            type="button"
            className="ledTool ledAdd"
            aria-label="색 추가"
            disabled={pic.palette.length >= 15}
            onClick={() =>
              update(
                (p) => addColor(p, nextColor(p.palette)),
                (n) => ({ color: n.palette.length }),
              )
            }
          >
            <LedIcon name="plus" size={14} />
          </button>
        </div>
        {color > 0 && (
          <div className="ledPicked">
            <input
              type="color"
              aria-label="고른 색 바꾸기"
              value={pic.palette[color - 1].toLowerCase()}
              onChange={(e) => update((p) => setColor(p, color - 1, e.target.value))}
            />
            <span className="ledHex">{pic.palette[color - 1].toUpperCase()}</span>
            <button
              type="button"
              className="ledLink"
              disabled={pic.palette.length <= 1}
              onClick={() => update((p) => removeColor(p, color - 1))}
            >
              이 색 빼기
            </button>
          </div>
        )}
      </section>

      <LedFrames
        pic={pic}
        frame={frame}
        playing={play ?? undefined}
        onPick={setFrame}
        onEdit={(fn, to) => update(fn, to === undefined ? undefined : () => ({ frame: to }))}
        note={st.note}
        onAddImage={() => fileRef.current?.click()}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="led-file"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          importFiles(files);
        }}
      />
      {err && <p role="alert">{err}</p>}

      <div className="ledBottom">
        {dirty && <span className="ledDirty">저장하지 않은 변경이 있어요</span>}
        {onReset && (initial !== null || dirty) && (
          <button
            type="button"
            className="ledReset"
            onClick={() => {
              // 그림이 없던 항목은 initial이 null 그대로라 새로 시작되지 않는다: 칠하던 것을 직접 지운다
              setPlay(null);
              setSt(fresh(null));
              onReset();
            }}
          >
            기본으로 되돌리기
          </button>
        )}
        <button
          type="button"
          className="ledSave"
          onClick={() => {
            setPlay(null);
            onSave(pic);
          }}
        >
          {saveLabel}
        </button>
      </div>
    </div>
  );
}
