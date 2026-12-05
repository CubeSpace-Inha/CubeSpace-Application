import { frameAt, type LedPic } from "@cubespace/protocol";
import { useEffect, useState } from "react";
import "./PicView.css";

// 8 × 8 그림. 여러 장이면 장 시간대로 넘기고, 반복을 끈 그림은 마지막 장에서 멈춘다
export function PicView({ pic, size = 64, label }: { pic: LedPic; size?: number; label: string }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (pic.frames.length < 2) return;
    const start = performance.now();
    const id = setInterval(() => setFrame(frameAt(pic, performance.now() - start)), 40);
    return () => clearInterval(id);
  }, [pic]);
  const f = pic.frames[Math.min(frame, pic.frames.length - 1)];
  return (
    <div className="picView" role="img" aria-label={label} style={{ width: size, height: size }}>
      {f.px.map((v, i) => (
        <i key={i} style={{ background: v === 0 ? undefined : pic.palette[v - 1] }} />
      ))}
    </div>
  );
}
