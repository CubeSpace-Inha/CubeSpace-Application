import { useState } from "react";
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

export function LedEditor({
  initial,
  note = DARK_NOTE,
  onSave,
  onReset,
}: {
  initial: LedPic | null;
  note?: string;
  onSave: (p: LedPic) => void;
  onReset?: () => void;
}) {
  const [pic, setPic] = useState<LedPic>(initial ?? blankPic());
  const [frame, setFrame] = useState(0);
  const [color, setPicked] = useState(1); // 0 = 지우개
  const [err, setErr] = useState("");
  const f = pic.frames[frame];

  // 장 · 색이 줄어도 고른 번호가 범위를 벗어나지 않게 맞춘다
  const edit = (next: LedPic) => {
    setPic(next);
    setFrame((i) => Math.min(i, next.frames.length - 1));
    setPicked((c) => Math.min(c, next.palette.length));
  };

  const importImage = (file: File) => {
    setErr("");
    readImageFrames(file)
      .then((frames) => {
        edit(imageToPic(frames, pic.loop));
        setFrame(0);
      })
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
            onMouseDown={() => edit(paint(pic, frame, i, color))}
            onMouseEnter={(e) => e.buttons === 1 && edit(paint(pic, frame, i, color))}
            onClick={() => edit(paint(pic, frame, i, color))}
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
              onChange={(e) => edit(setColor(pic, color - 1, e.target.value))}
            />
          )}
          <button
            type="button"
            className="btn sm"
            disabled={pic.palette.length >= 15}
            onClick={() => {
              edit(addColor(pic, "#FF3B30"));
              setPicked(pic.palette.length + 1);
            }}
          >
            색 추가
          </button>
          <button
            type="button"
            className="btn sm"
            disabled={color === 0 || pic.palette.length <= 1}
            onClick={() => edit(removeColor(pic, color - 1))}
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
            onClick={() => {
              edit(addFrame(pic));
              setFrame(pic.frames.length);
            }}
          >
            장 추가
          </button>
          <button
            type="button"
            className="btn sm"
            disabled={pic.frames.length >= 16}
            onClick={() => {
              edit(dupFrame(pic, frame));
              setFrame(frame + 1);
            }}
          >
            장 복제
          </button>
          <button
            type="button"
            className="btn sm"
            disabled={pic.frames.length <= 1}
            onClick={() => edit(removeFrame(pic, frame))}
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
              onChange={(e) => edit(setFrameMs(pic, frame, Number(e.target.value)))}
            />
          </label>
          <label>
            <input type="checkbox" checked={pic.loop} onChange={(e) => edit({ ...pic, loop: e.target.checked })} /> 반복
          </label>
        </div>
        <div className="ledRow">
          <label className="btn sm">
            이미지 넣기
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) importImage(file);
              }}
            />
          </label>
          <PicView pic={pic} size={40} label="미리보기" />
        </div>
        {err && <p role="alert">{err}</p>}
        <p className="ledNote">{note}</p>
        <div className="ledRow">
          <button type="button" className="btn sm pri" onClick={() => onSave(pic)}>
            저장
          </button>
          {onReset && (
            <button type="button" className="btn sm" onClick={onReset}>
              기본으로 되돌리기
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
