import { memo } from "react";
import type { LedFrame } from "@cubespace/protocol";

// 긴 펌웨어 애니메이션도 한 번에 펼칠 수 있게 같은 색의 칸을 한 경로에 그린다.
export const FrameThumbnail = memo(function FrameThumbnail({
  frame,
  palette,
  label,
}: {
  frame: LedFrame;
  palette: string[];
  label: string;
}) {
  const paths = new Map<number, string>();
  frame.px.forEach((color, i) => {
    const square = `M${(i % 8) * 6} ${Math.floor(i / 8) * 6}h5v5h-5z`;
    paths.set(color, (paths.get(color) ?? "") + square);
  });
  return (
    <svg width="46" height="46" viewBox="0 0 47 47" role="img" aria-label={label}>
      {Array.from(paths, ([color, d]) => (
        <path key={color} d={d} fill={color ? palette[color - 1] : "rgba(255,255,255,.08)"} />
      ))}
    </svg>
  );
});
