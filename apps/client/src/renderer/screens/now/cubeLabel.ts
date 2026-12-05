import type { Snapshot } from "@cubespace/protocol";
import { heldPreset, heldWindow } from "../../model/held";
import type { CubeView } from "../../model/devices";

// 큐브 단추의 이름표: "큐브 A, 패드 위, 배터리 78%, cube-space 맡음". 배터리를 모르면 배터리 말은 뺀다.
export function cubeLabel(s: Snapshot, v: CubeView): string {
  const { cube: c, text } = v;
  const held = c.mode === "ai" ? heldPreset(s, c) : heldWindow(s, c);
  return [`큐브 ${c.name}`, text, c.battPct === null ? null : `배터리 ${c.battPct}%`, held && `${held.title} 맡음`]
    .filter(Boolean)
    .join(", ");
}
