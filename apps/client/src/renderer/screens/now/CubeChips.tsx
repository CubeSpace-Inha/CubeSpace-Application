import type { Holder } from "../../model/presets";
import { CubeTile } from "../../parts/CubeTile";

// 프리셋을 담은 큐브와 범위(시안 cuChips()). 그 큐브가 지금 고른 줄이면 큐브 글자 아래 보라 밑줄이고, showNow면 "지금"도 적는다
export function CubeChips({ holders, showNow = false }: { holders: Holder[]; showNow?: boolean }) {
  const groups = new Map<string, Holder[]>();
  for (const holder of holders) {
    const key = showNow ? JSON.stringify([holder.stage, holder.now]) : holder.stage;
    const group = groups.get(key);
    if (group) group.push(holder);
    else groups.set(key, [holder]);
  }
  return (
    <>
      {Array.from(groups, ([key, group]) => (
        <span key={key} className="pcu">
          <span className="pcu-tiles">
            {group.map(({ cube, now }, index) => (
              <CubeTile key={index} name={cube.name} color={now ? "var(--z4)" : undefined} />
            ))}
          </span>
          <span className="pcu-scope">{group[0]!.label}</span>
          {showNow && group[0]!.now && <em>지금</em>}
        </span>
      ))}
    </>
  );
}
