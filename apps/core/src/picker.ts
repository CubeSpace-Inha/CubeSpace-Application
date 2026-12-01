import {
  settingLabel,
  type Cube,
  type PickerItem,
  type Snapshot,
  type WindowCommand,
  type WindowId,
} from "@cubespace/protocol";
import { bindWindow, unbind } from "./bind";
import { notify } from "./notice";
import type { Store } from "./store";

// 큐브를 돌려 고르기. 창 모드 큐브는 묶을 창을, AI 모드 큐브는 전환 목록의 프리셋을 고른다.
// 마지막 돌리기에서 PICK_HOLD_MS가 지나면 확정한다. 스냅샷 초안을 고치는 함수와 확정 타이머(attachPicker)로 나뉜다.

export const PICK_HOLD_MS = 1500;
export const NONE = "none"; // 묶지 않음 줄

const settingId = (x: { usage: string; stage: string }) => `${x.usage}|${x.stage}`;

// 고르기 후보가 될 수 있는 창(소유자는 따지지 않는다). 패드 그림도 같은 거르기를 쓴다
export function pickable(s: Snapshot, w: Snapshot["windows"][number]): boolean {
  const r = s.settings.rules;
  return (w.status === "linked" || w.status === "minimized") && !(r.topSkip && w.top) && !r.skipApps.includes(w.app);
}

// 묶을 수 있는 창(s.windows 순서) + 맨 끝 묶지 않음
export function windowItems(s: Snapshot, c: Cube): PickerItem[] {
  const items = s.windows
    .filter((w) => pickable(s, w) && (w.owner === null || w.owner === c.name))
    .map((w) => ({ id: w.id, title: w.title || w.app, sub: w.app, app: w.app }));
  return [...items, { id: NONE, title: "묶지 않음", sub: "" }];
}

// 전환 목록의 줄마다 한 줄. 프리셋이 사라진 줄은 뺀다
export function usageItems(s: Snapshot, c: Cube): PickerItem[] {
  return c.settings.flatMap((x) => {
    const u = s.usages.find((y) => y.id === x.usage);
    return u ? [{ id: settingId(x), title: u.name, sub: settingLabel(u, x.stage) }] : [];
  });
}

const itemsOf = (s: Snapshot, c: Cube, kind: "window" | "usage") =>
  kind === "window" ? windowItems(s, c) : usageItems(s, c);

export function turn(s: Snapshot, mac4: string, dir: "cw" | "ccw", now: number): void {
  const c = s.cubes.find((x) => x.mac4 === mac4);
  if (!c || c.link === "down" || !c.xy) return; // 살짝 뜬 동안에도 받는다
  const p = s.picker;
  if (p?.slot === c.slot) {
    p.index = (p.index + (dir === "cw" ? 1 : p.items.length - 1)) % p.items.length;
    p.until = now + PICK_HOLD_MS;
    return;
  }
  // 한 번에 한 큐브의 목록만 뜬다. 첫 돌리기는 열기만 하고 강조는 지금 묶인 창 · 지금 세팅에서 시작한다
  s.picker = null;
  const kind = c.mode === "window" ? "window" : "usage";
  const items = itemsOf(s, c, kind);
  if (items.length < 2) {
    // 창: 묶지 않음 말고 후보가 없다. 세팅: 고를 것이 하나 이하
    notify(s, c.slot, kind === "window" ? "noWindows" : items.length ? "oneSetting" : "noSettings", now);
    return;
  }
  s.notice = null;
  const set = c.settings[c.current];
  const cur = kind === "window" ? c.window : set && settingId(set);
  const at = items.findIndex((i) => i.id === cur);
  s.picker = { slot: c.slot, kind, items, index: Math.max(0, at), until: now + PICK_HOLD_MS };
}

// 목록을 연 뒤 사라졌거나 조건을 잃은 줄을 뺀다. 후보를 바꾸는 store.change 안에서 부른다
export function prune(s: Snapshot, now: number): void {
  const p = s.picker;
  if (!p) return;
  const c = s.cubes.find((x) => x.slot === p.slot);
  if (!c) {
    s.picker = null;
    return;
  }
  const live = new Set(itemsOf(s, c, p.kind).map((i) => i.id));
  const keep = (i: PickerItem) => i.id === NONE || live.has(i.id);
  const hi = p.items[p.index]?.id;
  const before = p.items.slice(0, p.index).filter(keep).length;
  p.items = p.items.filter(keep);
  const at = p.items.findIndex((i) => i.id === hi);
  if (at >= 0) {
    p.index = at; // 앞 줄이 빠져도 강조는 같은 줄에 남고 시간도 그대로
  } else {
    // 강조 줄 자신이 빠지면 남은 다음 줄(끝이었으면 마지막 줄)로 옮기고 다시 센다.
    // 전환 목록 current를 옮기는 규칙(filterSettings)과 같아야 지금 줄을 강조하던 목록이 지금 줄에 남는다
    p.index = Math.min(before, Math.max(0, p.items.length - 1));
    p.until = now + PICK_HOLD_MS;
  }
  // 창: 묶지 않음만 남음, 세팅: 하나 이하
  if (p.items.length < 2) s.picker = null;
}

// 강조 줄로 확정하고 목록을 닫는다. 최소화를 시킬 창 id를 돌려준다(묶지 않음으로 풀었거나 다른 창으로 바꿨을 때의 앞 창)
export function commit(s: Snapshot): WindowId | null {
  const p = s.picker;
  s.picker = null;
  const c = p && s.cubes.find((x) => x.slot === p.slot);
  const id = p?.items[p.index]?.id;
  // 그사이 후보에서 빠진 줄이면 아무것도 바꾸지 않는다
  if (!p || !c || id === undefined || !itemsOf(s, c, p.kind).some((i) => i.id === id)) return null;
  if (p.kind === "usage") {
    const at = c.settings.findIndex((x) => settingId(x) === id);
    if (at >= 0) c.current = at;
    return null;
  }
  if (id === NONE) return c.window ? unbind(s, c) : null;
  const prev = s.windows.find((w) => w.id === c.window);
  bindWindow(s, c, id); // 지금 묶인 창이면 아무 일도 없다
  // 앞 창을 그 칸에 두면 새 창이 뒤에 가려질 수 있다. 옮길 수 없는 창(관리자 권한 · 응답 없음)은 상태를 그대로 둔다
  if (!prev || prev.id === id || prev.status !== "linked") return null;
  prev.status = "minimized";
  return prev.id;
}

// picker.until마다 타이머 하나를 걸고, 울리면 확정한다. 창 명령은 store.change가 끝난 뒤 보낸다
export function attachPicker(store: Store, side: { command(hwnd: string, cmd: WindowCommand): void }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let armed: number | null = null;

  function fire() {
    const p = store.get().picker;
    if (!p) return;
    // 아직 확정 시각 전이면(타이머가 Date.now보다 조금 일찍 울릴 수 있다) 남은 만큼 다시 건다
    const left = p.until - Date.now();
    if (left > 0) {
      clearTimeout(timer);
      timer = setTimeout(fire, left);
      return;
    }
    let hwnd = null as WindowId | null;
    store.change((s) => (hwnd = commit(s)));
    if (hwnd) side.command(hwnd, "minOnly");
  }

  function arm(s: Snapshot) {
    const until = s.picker?.until ?? null;
    if (until === armed) return;
    clearTimeout(timer);
    armed = until;
    timer = until === null ? undefined : setTimeout(fire, until - Date.now());
  }

  arm(store.get());
  const off = store.subscribe(arm);
  return {
    stop() {
      off();
      clearTimeout(timer);
    },
  };
}
