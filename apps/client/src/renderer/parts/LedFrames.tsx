import { useRef } from "react";
import type { LedPic } from "@cubespace/protocol";
import { addFrame, dupFrame, moveFrame, msText, removeFrame, setFrameMs } from "../model/picEdit";
import { PicView } from "./PicView";
import { Switch } from "./Switch";

const MAX_FRAMES = 16;
const isFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

// 장 묶음: 썸네일 줄 · 장 추가/이미지 · 장 시간 · 반복 · 옮기기/복제/빼기
export function LedFrames({
  pic,
  frame,
  playing,
  onPick,
  onEdit,
  note,
  onAddImage,
}: {
  pic: LedPic;
  frame: number;
  playing?: number; // 재생 중인 장(Task 5)
  onPick: (i: number) => void;
  onEdit: (fn: (p: LedPic) => LedPic, frame?: number) => void; // frame을 주면 편집 뒤 그 장을 고른다
  note?: string; // 이미지 넣기 결과. 있는 동안 안내 줄 자리에 보인다
  onAddImage: () => void;
}) {
  const dragFrom = useRef<number | null>(null);
  const n = pic.frames.length;
  const f = pic.frames[frame];
  const move = (from: number, to: number) => onEdit((p) => moveFrame(p, from, to), to);

  return (
    <section className="ledFrames" aria-label="장">
      <div className="ledHead">
        <b>장</b>
        <span>
          {n} / {MAX_FRAMES}
        </span>
      </div>
      <div className="ledThumbs">
        {pic.frames.map((fr, i) => (
          <button
            key={i}
            type="button"
            className="ledThumb"
            draggable
            aria-label={`${i + 1}장, ${msText(fr.ms)}`}
            aria-pressed={i === frame}
            data-playing={i === playing || undefined}
            onClick={() => onPick(i)}
            onDragStart={() => (dragFrom.current = i)}
            onDragEnd={() => (dragFrom.current = null)}
            onDragOver={(e) => !isFiles(e) && e.preventDefault()}
            onDrop={(e) => {
              if (isFiles(e)) return; // 파일은 편집기 뿌리가 받는다. 장 옮기기와 섞지 않는다
              e.preventDefault();
              if (dragFrom.current !== null) move(dragFrom.current, i);
              dragFrom.current = null;
            }}
          >
            <PicView pic={{ ...pic, frames: [fr] }} size={40} label={`${i + 1}장 그림`} />
          </button>
        ))}
      </div>
      <div className="ledRow">
        <button type="button" className="btn sm" disabled={n >= MAX_FRAMES} onClick={() => onEdit(addFrame, n)}>
          빈 장 추가
        </button>
        <button type="button" className="btn sm" onClick={onAddImage}>
          이미지 넣기
        </button>
      </div>
      {note ? (
        <p className="ledNote" role="status">
          {note}
        </p>
      ) : (
        <p className="ledNote">
          이미지는 여러 장을 한 번에 넣을 수 있어요. 파일 이름 순서대로 장이 되고, 장은 끌어서 순서를 바꿔요.
        </p>
      )}
      <div className="ledRow">
        <button
          type="button"
          className="btn sm"
          aria-label="장 시간 줄이기"
          onClick={() => onEdit((p) => setFrameMs(p, frame, f.ms - 100))}
        >
          −
        </button>
        <span className="ledMs">{msText(f.ms)}</span>
        <button
          type="button"
          className="btn sm"
          aria-label="장 시간 늘리기"
          onClick={() => onEdit((p) => setFrameMs(p, frame, f.ms + 100))}
        >
          +
        </button>
        <span className="ledLoop">
          반복 <Switch label="반복" checked={pic.loop} onChange={(loop) => onEdit((p) => ({ ...p, loop }))} />
        </span>
      </div>
      <div className="ledRow">
        <button
          type="button"
          className="btn sm"
          aria-label="이 장을 앞으로 옮기기"
          disabled={frame <= 0}
          onClick={() => move(frame, frame - 1)}
        >
          ←
        </button>
        <button
          type="button"
          className="btn sm"
          aria-label="이 장을 뒤로 옮기기"
          disabled={frame >= n - 1}
          onClick={() => move(frame, frame + 1)}
        >
          →
        </button>
        <button
          type="button"
          className="btn sm"
          aria-label="이 장 복제"
          disabled={n >= MAX_FRAMES}
          onClick={() => onEdit((p) => dupFrame(p, frame), frame + 1)}
        >
          ⧉
        </button>
        <button
          type="button"
          className="btn sm"
          aria-label="이 장 빼기"
          disabled={n <= 1}
          onClick={() => onEdit((p) => removeFrame(p, frame))}
        >
          ✕
        </button>
      </div>
    </section>
  );
}
