import type { Cube, Snapshot } from "./snapshot";

// 고르기 후보가 될 수 있는 창(소유자는 따지지 않는다). 패드 그림도 같은 거르기를 쓴다
export function pickable(s: Snapshot, w: Snapshot["windows"][number]): boolean {
  const r = s.settings.rules;
  return (w.status === "linked" || w.status === "minimized") && !(r.topSkip && w.top) && !r.skipApps.includes(w.app);
}

// 창 이름 두 줄: 제목(없으면 앱 이름)과 앱 이름. 제목과 앱 이름이 같으면(대소문자 · 앞뒤 공백 무시) 앱 이름 줄은 비운다
export function windowName(w: { title: string; app: string }): { title: string; sub: string } {
  const title = w.title.trim() || w.app;
  return { title, sub: title.toLowerCase() === w.app.trim().toLowerCase() ? "" : w.app };
}

// 그 큐브에 묶을 수 있는 창(s.windows 순서): 큐브를 돌려 고를 때와 화면의 창 변경이 같이 쓴다
export const windowChoices = (s: Snapshot, c: Cube): Snapshot["windows"] =>
  s.windows.filter((w) => pickable(s, w) && (w.owner === null || w.owner === c.name));
