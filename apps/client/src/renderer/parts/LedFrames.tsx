import { useEffect, useRef, useState } from "react";
import type { LedPic } from "@cubespace/protocol";
import { addFrame, dupFrame, moveFrame, msText, removeFrame, setFrameMs } from "../model/picEdit";
import { LedIcon } from "./LedIcon";
import { FrameThumbnail } from "./FrameThumbnail";
import { Switch } from "./Switch";

const MAX_FRAMES = 16;
const isFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

// 장 묶음: 썸네일 줄 · 장 추가/이미지 · 장 시간 · 반복 · 옮기기/복제/빼기
export function LedFrames({
  pic,
  readOnly,
  timingNote,
  frame,
  playing,
  onPick,
  onEdit,
  onPlay,
  canPlay,
  onion,
  onOnion,
  onAddImage,
}: {
  pic: LedPic;
  readOnly: boolean;
  timingNote?: string;
  frame: number;
  playing?: number; // 재생 중인 장
  onPick: (i: number) => void;
  onEdit: (fn: (p: LedPic) => LedPic, frame?: number) => void; // frame을 주면 편집 뒤 그 장을 고른다
  onPlay: () => void;
  canPlay: boolean;
  onion: boolean;
  onOnion: (on: boolean) => void;
  onAddImage: () => void;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const n = pic.frames.length;
  const f = pic.frames[frame];
  const shown = playing ?? frame; // 테 · 번호 강조는 화면에 보이는 장 하나
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = strip.current;
    const tile = row?.children[shown] as HTMLElement | undefined;
    if (!row || !tile) return;
    const offset = tile.getBoundingClientRect().left - row.getBoundingClientRect().left;
    if (offset < 0) row.scrollLeft += offset;
    else if (offset + tile.offsetWidth > row.clientWidth) row.scrollLeft += offset + tile.offsetWidth - row.clientWidth;
  }, [shown]);
  const move = (from: number, to: number) => onEdit((p) => moveFrame(p, from, to), to);
  const endDrag = () => {
    setDragging(null);
    setOver(null);
  };

  return (
    <section className="ledFrames" aria-label="장" data-timing={timingNote ? "" : undefined}>
      {timingNote && <p className="ledSourceTiming">{timingNote}</p>}
      <div className="ledHead">
        <b>장</b>
        <span>{readOnly ? `${n}장` : `${n} / ${MAX_FRAMES}`}</span>
      </div>
      <div className="ledFrameStrip">
        <span className="ledFrameCount" aria-label="현재 장">
          {shown + 1} / {n}
        </span>
        <button
          className="ledPlayback"
          title={playing === undefined ? "재생" : "멈춤"}
          aria-label={playing === undefined ? "재생" : "멈춤"}
          disabled={!canPlay}
          aria-pressed={playing !== undefined}
          onClick={onPlay}
        >
          {playing === undefined ? <LedIcon name="play" size={22} /> : <LedIcon name="stop" size={18} />}
        </button>
        <div className="ledThumbs" ref={strip}>
          {pic.frames.map((fr, i) => (
            <button
              key={i}
              type="button"
              className="ledThumb"
              draggable={!readOnly}
              aria-label={`${i + 1}장, ${msText(fr.ms)}`}
              aria-pressed={i === frame}
              data-shown={i === shown || undefined}
              data-dragging={i === dragging || undefined}
              data-over={(i === over && i !== dragging) || undefined}
              onClick={() => onPick(i)}
              onDragStart={() => !readOnly && setDragging(i)}
              onDragEnd={endDrag}
              onDragOver={(e) => {
                if (isFiles(e)) return;
                e.preventDefault();
                if (dragging !== null) setOver(i);
              }}
              onDragLeave={(e) => {
                // 단추 안쪽 요소로 옮겨 갈 때는 놓을 자리 표시를 지키고, 밖으로 나갈 때만 지운다
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === i ? null : o));
              }}
              onDrop={(e) => {
                if (isFiles(e)) return; // 파일은 편집기 뿌리가 받는다. 장 옮기기와 섞지 않는다
                e.preventDefault();
                if (dragging !== null) move(dragging, i);
                endDrag();
              }}
            >
              <span className="ledThumbBox">
                <FrameThumbnail frame={fr} palette={pic.palette} label={`${i + 1}장 그림`} />
              </span>
              <span className="ledThumbNum">{i + 1}</span>
            </button>
          ))}
          {!readOnly && (
            <>
              <button
                type="button"
                className="ledAddTile"
                aria-label="빈 장 추가"
                disabled={n >= MAX_FRAMES}
                onClick={() => onEdit(addFrame, n)}
              >
                <span className="ledAddBox">
                  <LedIcon name="plus" />
                </span>
                <span className="ledThumbNum">빈 장</span>
              </button>
              <button
                type="button"
                className="ledAddTile ledAddImage"
                aria-label="이미지 넣기"
                title="여러 장을 고르면 파일 이름 순서대로 장이 돼요"
                onClick={onAddImage}
              >
                <span className="ledAddBox">
                  <LedIcon name="image" size={18} />
                </span>
                <span className="ledThumbNum">이미지</span>
              </button>
            </>
          )}
        </div>
      </div>
      {!readOnly && (
        <div className="ledFrameTools" role="group" aria-label="고른 장">
          <button
            type="button"
            aria-label="이 장을 앞으로 옮기기"
            title="앞으로 옮기기"
            disabled={frame <= 0}
            onClick={() => move(frame, frame - 1)}
          >
            <LedIcon name="left" />
          </button>
          <button
            type="button"
            aria-label="이 장을 뒤로 옮기기"
            title="뒤로 옮기기"
            disabled={frame >= n - 1}
            onClick={() => move(frame, frame + 1)}
          >
            <LedIcon name="right" />
          </button>
          <button
            type="button"
            aria-label="이 장 복제"
            title="복제"
            disabled={n >= MAX_FRAMES}
            onClick={() => onEdit((p) => dupFrame(p, frame), frame + 1)}
          >
            <LedIcon name="copy" />
          </button>
          <button
            type="button"
            aria-label="이 장 빼기"
            title="빼기"
            disabled={n <= 1}
            onClick={() => onEdit((p) => removeFrame(p, frame))}
          >
            <LedIcon name="trash" />
          </button>
        </div>
      )}
      <div className="ledRow">
        <button
          className="ledOnion"
          aria-label="앞 장 흐리게"
          title="앞 장을 흐리게 겹쳐 보여요. 반복이 켜져 있으면 1장에서는 마지막 장을 보여요."
          aria-pressed={onion}
          onClick={() => onOnion(!onion)}
        >
          <LedIcon name="onion" size={17} />
        </button>
        <div className="ledStepper">
          <button
            type="button"
            disabled={readOnly}
            aria-label="장 시간 줄이기"
            onClick={() => onEdit((p) => setFrameMs(p, frame, f.ms - 100))}
          >
            <LedIcon name="minus" size={12} />
          </button>
          <span className="ledMs">{msText(pic.frames[shown].ms)}</span>
          <button
            type="button"
            disabled={readOnly}
            aria-label="장 시간 늘리기"
            onClick={() => onEdit((p) => setFrameMs(p, frame, f.ms + 100))}
          >
            <LedIcon name="plus" size={12} />
          </button>
        </div>
        <span className="ledLoop">
          <Switch
            disabled={readOnly}
            label="반복"
            checked={pic.loop}
            onChange={(loop) => onEdit((p) => ({ ...p, loop }))}
          />
          반복
        </span>
      </div>
    </section>
  );
}
