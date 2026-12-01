import type { Holder } from "../../model/presets";
import { CubeTile } from "../../parts/CubeTile";

// 프리셋을 담은 큐브와 범위(시안 cuChips()). 그 큐브가 지금 고른 줄이면 큐브 글자 아래 보라 밑줄이고, showNow면 "지금"도 적는다
export function CubeChips({ holders, showNow = false }: { holders: Holder[]; showNow?: boolean }) {
  return (
    <>
      {holders.map((h, i) => (
        <span key={i} className="pcu">
          <CubeTile name={h.cube.name} color={h.now ? "var(--z4)" : undefined} />
          {h.label}
          {showNow && h.now && <em>지금</em>}
        </span>
      ))}
    </>
  );
}
