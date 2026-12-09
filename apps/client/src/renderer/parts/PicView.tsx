import type { LedPic } from "@cubespace/protocol";
import { usePicFrame } from "../hooks/usePicFrame";
import "./PicView.css";

// 8 × 8 그림. 여러 장이면 장 시간대로 넘기고, 반복을 끈 그림은 마지막 장에서 멈춘다
export function PicView({
  pic,
  size = 64,
  label,
  look,
  glow,
}: {
  pic: LedPic;
  size?: number;
  label: string;
  look?: "tile" | "thumb"; // 없으면 지금 모양. 바탕 · 여백은 감싸는 쪽이 그린다
  glow?: number; // 켜진 칸의 빛남 크기(px)
}) {
  const frame = usePicFrame(pic);
  const f = pic.frames[frame];
  return (
    <div
      className={look ? `picView ${look}` : "picView"}
      role="img"
      aria-label={label}
      style={{ width: size, height: size }}
    >
      {f.px.map((v, i) => {
        const color = v === 0 ? undefined : pic.palette[v - 1];
        return (
          <i key={i} style={{ background: color, boxShadow: color && glow ? `0 0 ${glow}px ${color}` : undefined }} />
        );
      })}
    </div>
  );
}
