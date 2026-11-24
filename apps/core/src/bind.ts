import type { Cube, Snapshot, WindowId } from "@cubespace/protocol";

// 창을 큐브에 묶거나 푸는 규칙. 스냅샷 초안(store.change 안)을 고친다.

// 다른 큐브의 창이면 맞바꾼다. 아니면 지금 창은 담당 없는 창이 된다(최소화는 부르는 쪽 일이다)
export function bindWindow(s: Snapshot, c: Cube, id: WindowId): void {
  const w = s.windows.find((x) => x.id === id);
  if (!w || c.window === id) return;
  const other = w.owner ? s.cubes.find((x) => x.name === w.owner) : undefined;
  const cur = s.windows.find((x) => x.id === c.window);
  if (other) other.window = cur?.id ?? null;
  if (cur) cur.owner = other?.name ?? null;
  w.owner = c.name;
  w.status = "linked";
  c.window = w.id;
  if (c.state === "idle" && c.link === "up") c.state = "run";
}

// 묶음을 푼다: 창은 담당 없는 최소화 창, 큐브는 빈다. 최소화를 시킬 창 id를 돌려준다(없으면 null)
export function unbind(s: Snapshot, c: Cube): WindowId | null {
  const w = s.windows.find((x) => x.id === c.window);
  if (w) Object.assign(w, { owner: null, status: "minimized" });
  c.window = null;
  c.state = "idle";
  return w?.id ?? null;
}
