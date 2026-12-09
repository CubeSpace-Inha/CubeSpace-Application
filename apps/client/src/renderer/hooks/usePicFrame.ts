import { frameAt, type LedPic } from "@cubespace/protocol";
import { useEffect, useMemo, useState } from "react";

// 같은 내용의 스냅샷이 다시 와도 애니메이션의 시작 시각을 유지한다.
export function usePicFrame(pic?: LedPic | null): number {
  const key = useMemo(() => (pic && pic.frames.length > 1 ? JSON.stringify(pic) : ""), [pic]);
  const [shown, setShown] = useState({ key, pic });
  const [frame, setFrame] = useState(0);
  if (shown.key !== key) {
    setShown({ key, pic });
    setFrame(0);
  }
  useEffect(() => {
    const animation = shown.pic;
    if (!animation || animation.frames.length < 2) return;
    const start = performance.now();
    const id = setInterval(() => setFrame(frameAt(animation, performance.now() - start)), 40);
    return () => clearInterval(id);
  }, [shown]);
  return Math.min(frame, (pic?.frames.length ?? 1) - 1);
}
