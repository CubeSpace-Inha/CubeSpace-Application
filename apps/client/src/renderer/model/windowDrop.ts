import { pickable, type Slot, type Snapshot } from "@cubespace/protocol";

// 창 줄을 큐브에 놓을 수 있나(홈 오른쪽 바의 창 끌기). 고르기 후보 창이고, 다른 큐브가 맡은 창이 아니어야 한다.
// AI 모드 큐브에도 놓을 수 있다(놓으면 창 모드로 바꾼 뒤 묶는다). 이미 그 창을 맡은 창 모드 큐브는 할 일이 없다
export function windowDropOk(s: Snapshot, id: string, slot: Slot): boolean {
  const c = s.cubes.find((x) => x.slot === slot);
  const w = s.windows.find((x) => x.id === id);
  if (!c || !w || !pickable(s, w)) return false;
  if (w.owner !== null && w.owner !== c.name) return false;
  return !(c.mode === "window" && c.window === id);
}
