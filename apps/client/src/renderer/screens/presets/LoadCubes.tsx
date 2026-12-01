import { useEffect, useRef } from "react";
import { settingLabel, type Snapshot, type Usage } from "@cubespace/protocol";
import type { Cube } from "@cubespace/protocol";
import { cubeList } from "../../model/presets";
import { CubeTile } from "../../parts/CubeTile";
import { ease, from } from "../../parts/motion";

// 큐브에 담기(시안 .load): 등록한 큐브마다 한 칸. 담겼으면 범위, 아니면 그 큐브 전환 목록의 다른 줄 수나 "비어 있음"이 아래에 적힌다.
// 새로 담긴 칸은 0.92배에서 살짝 넘쳤다 돌아온다.
export function LoadCubes({ s, u, onToggle }: { s: Snapshot; u: Usage; onToggle: (c: Cube, held: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const was = useRef<Set<string> | null>(null);
  const held = (c: Cube) => c.settings.some((x) => x.usage === u.id);
  const key = s.cubes
    .filter(held)
    .map((c) => c.name)
    .join();
  useEffect(() => {
    const now = new Set(key.split(",").filter(Boolean));
    const old = was.current;
    was.current = now;
    if (!old) return;
    let n = 0;
    for (const name of now) {
      if (old.has(name)) continue;
      const el = ref.current?.querySelector(`[data-cube="${name}"]`) ?? null;
      from(el, { transform: "scale(.92)" }, { duration: 400, easing: ease("back"), delay: n++ * 30 });
    }
  }, [key]);
  return (
    <div ref={ref} className="load">
      {s.cubes.map((c) => {
        const line = c.settings.find((x) => x.usage === u.id);
        const others = cubeList(s, c).filter((r) => r.u.id !== u.id).length;
        return (
          <button
            key={c.slot}
            type="button"
            className="lc"
            aria-pressed={!!line}
            aria-label={`큐브 ${c.name}`}
            data-cube={c.name}
            onClick={() => onToggle(c, !!line)}
          >
            <CubeTile name={c.name} />
            <small>{line ? settingLabel(u, line.stage) : others ? `다른 것 ${others}개` : "비어 있음"}</small>
          </button>
        );
      })}
    </div>
  );
}
