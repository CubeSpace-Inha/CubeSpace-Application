import type { Cube, Snapshot } from "./snapshot";

// 고르기 후보가 될 수 있는 창(소유자는 따지지 않는다). 패드 그림도 같은 거르기를 쓴다
export function pickable(s: Snapshot, w: Snapshot["windows"][number]): boolean {
  const r = s.settings.rules;
  return (w.status === "linked" || w.status === "minimized") && !(r.topSkip && w.top) && !r.skipApps.includes(w.app);
}

// 그 큐브에 묶을 수 있는 창(s.windows 순서): 큐브를 돌려 고를 때와 화면의 창 변경이 같이 쓴다
export const windowChoices = (s: Snapshot, c: Cube): Snapshot["windows"] =>
  s.windows.filter((w) => pickable(s, w) && (w.owner === null || w.owner === c.name));
