import type { Snapshot } from "@cubespace/protocol";
import type { PresetDrag } from "../../hooks/usePresetDrag";

// 끌 때 뜨는 놓을 자리 하나: 등록한 큐브 글자들(시안 .dzone .dcubes). 이미 전체 과정으로 담긴 큐브는 흐리다.
export function DropCubes({ s, drag }: { s: Snapshot; drag: PresetDrag }) {
  const held = (slot: number) =>
    s.cubes.find((c) => c.slot === slot)?.settings.some((x) => x.usage === drag.id && x.stage === "all") ?? false;
  const over = drag.over && drag.over !== "unused" ? drag.over.cube : null;
  const hint =
    over === null
      ? "담을 큐브에 놓으세요"
      : held(over)
        ? `이미 큐브 ${drag.overName}에 담겨 있어요`
        : `큐브 ${drag.overName}에 담기`;
  return (
    <div className={over !== null && !held(over) ? "dzone dover" : "dzone"} role="group" aria-label="놓을 자리">
      <span>{hint}</span>
      <div className="dcubes">
        {s.cubes.map((c) => (
          <i
            key={c.slot}
            className={["ct", held(c.slot) && "has", over === c.slot && "dover"].filter(Boolean).join(" ")}
            data-dropc={c.name}
          >
            {c.name}
          </i>
        ))}
      </div>
    </div>
  );
}
