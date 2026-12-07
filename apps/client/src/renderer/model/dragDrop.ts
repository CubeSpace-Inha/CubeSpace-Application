import { isSmall, type CubeSetting, type FrameInfo, type Slot, type Snapshot, type Usage } from "@cubespace/protocol";

export type DropTarget = { cube: Slot } | "unused" | "rotation";

// 프리셋 줄을 놓은 자리에서 불러야 할 화면 API(시안 drop()).
// 큐브에 놓으면 그 큐브에 전체 과정으로 담는다(이미 전체 과정으로 담겨 있으면 부르지 않는다).
// 쓰지 않는 쪽에 놓으면 그 프리셋이 든 큐브 슬롯 전부에서 뺀다. 둘 다 비면 할 일이 없다.
export function dropCalls(s: Snapshot, usage: string, to: DropTarget): { add?: [Slot, CubeSetting]; remove: Slot[] } {
  if (to === "unused") {
    return { remove: s.cubes.filter((c) => c.settings.some((x) => x.usage === usage)).map((c) => c.slot) };
  }
  if (to === "rotation") return { remove: [] };
  const held = s.cubes.find((c) => c.slot === to.cube)?.settings.some((x) => x.usage === usage && x.stage === "all");
  return held ? { remove: [] } : { add: [to.cube, { usage, stage: "all" }], remove: [] };
}

// 담았어요 · 뺐어요 알림 글(프리셋 화면 Sheet의 글과 같다. 큐브에 놓으면 범위는 늘 전체 과정이다)
export const addedText = (frames: FrameInfo[], cube: string, u: Usage): string =>
  `큐브 ${cube}에 ‘${u.name}’ 프리셋을 담았어요${isSmall(frames, u.frame) ? "" : ". 범위는 전체 과정"}`;
export const removedText = (cubes: string[], u: Usage): string =>
  `‘${u.name}’ 프리셋을 보관함으로 옮겼어요${cubes.length ? `. 큐브 ${cubes.join(", ")}의 배정을 해제했어요` : ""}`;
