import type { CSSProperties, ReactNode } from "react";

// 연결 줄의 장치 한 칸(시안 .node): 그림, 이름, 상태 글자. i는 처음 나타날 때 차례
export function RailNode(p: {
  className: string;
  i: number;
  label: string;
  tile: ReactNode;
  name: ReactNode;
  status: string;
  statusClass?: string;
  dev?: string;
  cube?: string;
}) {
  return (
    <button
      type="button"
      className={`node ${p.className}`}
      style={{ "--i": p.i } as CSSProperties}
      data-dev={p.dev}
      data-cube={p.cube}
      aria-label={p.label}
    >
      <span className="tile">{p.tile}</span>
      <span className="nm">{p.name}</span>
      <span className={p.statusClass ? `st ${p.statusClass}` : "st"}>{p.status}</span>
    </button>
  );
}
