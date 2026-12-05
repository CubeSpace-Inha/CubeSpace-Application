import { frameAt, type LedPic } from "@cubespace/protocol";
import { useEffect, useMemo, useState } from "react";
import "./PicView.css";

// 8 × 8 그림. 여러 장이면 장 시간대로 넘기고, 반복을 끈 그림은 마지막 장에서 멈춘다
export function PicView({ pic, size = 64, label }: { pic: LedPic; size?: number; label: string }) {
  const key = useMemo(() => JSON.stringify(pic), [pic]);
  const [shown, setShown] = useState({ key, pic });
  const [frame, setFrame] = useState(0);
  // 스냅샷마다 같은 내용의 새 객체가 오므로 내용이 바뀔 때만 움직임을 처음부터 다시 한다(렌더 중 조정)
  if (shown.key !== key) {
    setShown({ key, pic });
    setFrame(0);
  }
  const p = shown.pic;
  useEffect(() => {
    if (p.frames.length < 2) return;
    const start = performance.now();
    const id = setInterval(() => setFrame(frameAt(p, performance.now() - start)), 40);
    return () => clearInterval(id);
  }, [p]);
  const f = p.frames[Math.min(frame, p.frames.length - 1)];
  return (
    <div className="picView" role="img" aria-label={label} style={{ width: size, height: size }}>
      {f.px.map((v, i) => (
        <i key={i} style={{ background: v === 0 ? undefined : p.palette[v - 1] }} />
      ))}
    </div>
  );
}
