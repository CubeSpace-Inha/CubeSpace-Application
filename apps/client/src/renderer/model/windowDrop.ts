import { pickable, type Slot, type Snapshot } from "@cubespace/protocol";

// 창 줄을 놓는 자리: 큐브(그 큐브에 묶는다) 또는 묶지 않은 창 목록(맡은 큐브에서 푼다)
export type WindowDropTarget = { cube: Slot } | "unbound";

// 창 줄을 큐브에 놓을 수 있나(홈 오른쪽 바의 창 끌기). 고르기 후보 창이어야 한다.
// 다른 큐브가 맡은 창이면 그 큐브에서 풀고 묶는다. AI 모드 큐브는 창 모드로 바꾼 뒤 묶는다.
// 이미 그 창을 맡은 창 모드 큐브는 할 일이 없다
export function windowDropOk(s: Snapshot, id: string, slot: Slot): boolean {
  const c = s.cubes.find((x) => x.slot === slot);
  const w = s.windows.find((x) => x.id === id);
  if (!c || !w || !pickable(s, w)) return false;
  return !(c.mode === "window" && c.window === id);
}

// 묶지 않은 창 목록에 놓을 수 있나: 어느 큐브가 맡은 창이어야 풀 것이 있다
export function windowUnbindOk(s: Snapshot, id: string): boolean {
  const w = s.windows.find((x) => x.id === id);
  return !!w?.owner && s.cubes.some((c) => c.name === w.owner);
}
