import type { CSSProperties } from "react";

// 큐브 글자 타일(시안 .ct). 색을 주면 그 색 밑줄이 붙는다.
export function CubeTile({ name, color }: { name: string; color?: string }) {
  return (
    <i className="ct" style={color ? ({ "--z": color } as CSSProperties) : undefined}>
      {name}
    </i>
  );
}
