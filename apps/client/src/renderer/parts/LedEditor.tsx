import { useRef, useState } from "react";
import type { LedPic } from "@cubespace/protocol";
import {
  addColor,
  addFrame,
  blankPic,
  dupFrame,
  paint,
  removeColor,
  removeFrame,
  setColor,
  setFrameMs,
} from "../model/picEdit";
import { imageToPic } from "../model/imageToPic";
import { readImageFrames } from "./readImage";
import { PicView } from "./PicView";
import "./LedEditor.css";

const DARK_NOTE = "큐브에서는 더 어둡게 보여요";

type State = { pic: LedPic; frame: number; color: number }; // color 0 = 지우개
const fresh = (initial: LedPic | null): State => ({ pic: initial ?? blankPic(), frame: 0, color: 1 });

export function LedEditor({
  initial,
  note,
  saveLabel = "저장",
  onSave,
  onReset,
}: {
  initial: LedPic | null;
  note?: string; // 그림이 없는(기본 그대로인) 항목에만 보이는 안내
  saveLabel?: string; // 둘레에 다른 저장 단추가 있으면 헷갈리지 않게 이름을 바꾼다
  onSave: (p: LedPic) => void;
  onReset?: () => void;
}) {
  const [st, setSt] = useState(() => fresh(initial));
  const key = JSON.stringify(initial);
  const [seen, setSeen] = useState(key);
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // 그림의 내용이 바뀌면 안쪽 상태를 새로 시작한다(렌더 중 조정이라 effect가 필요 없다). 같은 내용의 새 객체
  // (스냅샷이 올 때마다 새로 오는 값)는 칠하던 것을 지우지 않는다. 대상이 바뀌면 부르는 쪽 key로 새로 연다
  if (key !== seen) {
    setSeen(key);
    setSt(fresh(initial));
  }

  const { pic, frame, color } = st;
  const f = pic.frames[frame];

  // 빠른 끌기에서 렌더 전에 여러 번 불려도 앞 칸이 지워지지 않게 늘 최신 상태에서 이어 만든다
  const update = (fn: (p: LedPic) => LedPic, pick?: (next: LedPic) => Partial<Pick<State, "frame" | "color">>) =>
    setSt((s) => {
      const next = fn(s.pic);
      const sel = { frame: s.frame, color: s.color, ...pick?.(next) };
      return {
        pic: next,
        frame: Math.min(sel.frame, next.frames.length - 1),
        color: Math.min(sel.color, next.palette.length),
      };
    });
  const setFrame = (i: number) => setSt((s) => ({ ...s, frame: i }));
  const setPicked = (c: number) => setSt((s) => ({ ...s, color: c }));
  const paintCell = (i: number) => update((p) => paint(p, frame, i, color));

  const importImage = (file: File) => {
    setErr("");
    readImageFrames(file)
      .then((frames) =>
        update(
          (p) => imageToPic(frames, p.loop),
          () => ({ frame: 0 }),
        ),
      )
      .catch(() => setErr("이미지를 읽지 못했어요"));
  };

  return (
    <div className="ledEd">
      <div className="ledGrid">
        {f.px.map((v, i) => (
          <button
            key={i}
            type="button"
            className="ledCell"
            aria-label={`${Math.floor(i / 8) + 1}행 ${(i % 8) + 1}열`}
            style={{ background: v === 0 ? undefined : pic.palette[v - 1] }}
            onMouseDown={() => paintCell(i)}
            onMouseEnter={(e) => e.buttons === 1 && paintCell(i)}
            onClick={() => paintCell(i)}
          />
        ))}
      </div>

      <div className="ledSide">
        <div className="ledRow" role="group" aria-label="색">
          <button
            type="button"
            className="ledSwatch"
            aria-label="지우개"
            aria-pressed={color === 0}
            onClick={() => setPicked(0)}
          >
            ✕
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
        </div>
        <div className="ledRow">
          {color > 0 && (
            <input
              type="color"
              aria-label="고른 색 바꾸기"
              value={pic.palette[color - 1].toLowerCase()}
              onChange={(e) => update((p) => setColor(p, color - 1, e.target.value))}
            />
          )}
          <button
            type="button"
            className="btn sm"
            disabled={pic.palette.length >= 15}
            onClick={() =>
              update(
                (p) => addColor(p, "#FF3B30"),
                (n) => ({ color: n.palette.length }),
              )
            }
          >
            색 추가
          </button>
          <button
            type="button"
            className="btn sm"
            disabled={color === 0 || pic.palette.length <= 1}
            onClick={() => update((p) => removeColor(p, color - 1))}
          >
            색 빼기
          </button>
        </div>

        <div className="ledRow" role="group" aria-label="장">
          {pic.frames.map((_, i) => (
            <button
              key={i}
              type="button"
              className="btn sm"
              aria-label={`장 ${i + 1}`}
              aria-pressed={i === frame}
              onClick={() => setFrame(i)}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <div className="ledRow">
          <button
            type="button"
            className="btn sm"
            disabled={pic.frames.length >= 16}
            onClick={() => update(addFrame, (n) => ({ frame: n.frames.length - 1 }))}
          >
            장 추가
          </button>
          <button
            type="button"
            className="btn sm"
            disabled={pic.frames.length >= 16}
            onClick={() =>
              update(
                (p) => dupFrame(p, frame),
                () => ({ frame: frame + 1 }),
              )
            }
          >
            장 복제
          </button>
          <button
            type="button"
            className="btn sm"
            disabled={pic.frames.length <= 1}
            onClick={() => update((p) => removeFrame(p, frame))}
          >
            장 빼기
          </button>
        </div>
        <div className="ledRow">
          <label>
            장 시간(ms){" "}
            <input
              type="number"
              min={1}
              max={65535}
              value={f.ms}
              onChange={(e) => update((p) => setFrameMs(p, frame, Number(e.target.value)))}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={pic.loop}
              onChange={(e) => update((p) => ({ ...p, loop: e.target.checked }))}
            />{" "}
            반복
          </label>
        </div>
        <div className="ledRow">
          <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>
            이미지 넣기
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            data-testid="led-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) importImage(file);
            }}
          />
          <PicView pic={pic} size={40} label="미리보기" />
        </div>
        {err && <p role="alert">{err}</p>}
        {initial === null && note && <p className="ledNote">{note}</p>}
        <p className="ledNote">{DARK_NOTE}</p>
        <div className="ledRow">
          <button type="button" className="btn sm pri" onClick={() => onSave(pic)}>
            {saveLabel}
          </button>
          {onReset && (
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                // 그림이 없던 항목은 initial이 null 그대로라 새로 시작되지 않는다: 칠하던 것을 직접 지운다
                setSt(fresh(null));
                onReset();
              }}
            >
              기본으로 되돌리기
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
