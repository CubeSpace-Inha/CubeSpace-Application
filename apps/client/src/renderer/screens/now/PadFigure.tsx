import type { Snapshot } from "@cubespace/protocol";
import type { CubeView } from "../../model/devices";
import type { Zone } from "../../model/zones";
import { CubeButton } from "./CubeButton";
import { zoneRect } from "./zoneRect";

// 책상 판의 패드(시안 padSvg() · .hw.pad). 큐브는 LED 영역 기준 mm 자리에 놓인다. 창 자리 테두리는 번짐 겹을 한 번 더 깐다.
// AI 모드 큐브의 칸(AI 창 자리)도 zones()가 넣어 테두리를 그린다. 도는 빛은 그리지 않는다.
export function PadFigure({ s, views, zs }: { s: Snapshot; views: CubeView[]; zs: Zone[] }) {
  const rects = zs.map((z, i) => {
    const r = zoneRect(z);
    return (
      r && (
        <rect
          key={i}
          className={`zb${z.lifted ? " lift" : ""}`}
          {...r}
          style={{ "--z": z.color } as React.CSSProperties}
        />
      )
    );
  });
  return (
    <div className="hw pad">
      <svg className="hwsvg" viewBox="0 0 223 140" aria-hidden="true">
        <rect className="body" width="223" height="140" rx="9" />
        <rect className="rim" x=".4" y=".4" width="222.2" height="139.2" rx="8.7" />
        <rect className="glass" x="3.6" y="2.2" width="215.8" height="135.6" rx="6.6" />
        <rect x="11.5" y="3.335" width="200" height="133.33" fill="url(#pLed)" />
        <g className="zones">
          <g className="blur" filter="url(#bloomP)">
            {rects}
          </g>
          {rects}
        </g>
        <rect className="sheen" x="3.6" y="2.2" width="215.8" height="135.6" rx="6.6" />
      </svg>
      {views.map((v) => {
        const [x, y] = v.cube.xy ?? [100, 66.67]; // 자리를 모르면 가운데
        return (
          <CubeButton
            key={v.cube.slot}
            s={s}
            v={v}
            at={{
              left: `calc(${Math.round((11.5 + x) * 100) / 100} * var(--mm))`,
              top: `calc(${Math.round((3.335 + y) * 100) / 100} * var(--mm))`,
            }}
          />
        );
      })}
    </div>
  );
}
