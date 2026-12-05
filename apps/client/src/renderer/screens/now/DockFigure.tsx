import type { Snapshot } from "@cubespace/protocol";
import type { CubeView } from "../../model/devices";
import { CubeButton } from "./CubeButton";

const f2 = (n: number) => Math.round(n * 100) / 100;
const WELLS = [0, 1].flatMap((r) => [0, 1, 2].map((c) => ({ x: 8.575 + c * 45.075, y: 13.27 + r * 49.77 })));

// 책상 판의 도크(시안 dockSvg() · .hw.dock): 칸 여섯. 도크는 통신을 하지 않아 어느 칸인지 모르므로 등록 번호 순으로 앞 칸부터 채운다.
export function DockFigure({ s, views }: { s: Snapshot; views: CubeView[] }) {
  return (
    <div className="hw dock">
      <svg className="hwsvg" viewBox="0 0 143.8 112.8" aria-hidden="true">
        <rect className="body" width="143.8" height="112.8" rx="9" />
        <rect className="rim" x=".4" y=".4" width="143" height="112" rx="8.7" />
        {WELLS.map(({ x, y }, i) => (
          <g key={i}>
            <rect className="wellc" x={f2(x)} y={f2(y)} width="36.5" height="36.5" rx="4.2" />
            <circle className="pin" cx={f2(x + 15.6)} cy={f2(y + 31.6)} r=".95" />
            <circle className="pin" cx={f2(x + 20.9)} cy={f2(y + 31.6)} r=".95" />
          </g>
        ))}
      </svg>
      {views.map((v, i) => (
        <CubeButton
          key={v.cube.slot}
          s={s}
          v={v}
          at={{
            left: `calc(${f2(26.825 + (i % 3) * 45.075)} * var(--mm))`,
            top: `calc(${f2(31.52 + Math.floor(i / 3) * 49.77)} * var(--mm))`,
          }}
        />
      ))}
    </div>
  );
}
