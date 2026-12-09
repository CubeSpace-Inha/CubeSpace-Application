import {
  settingLabel,
  hasRunnableStages,
  inRotation,
  orderedPresets,
  selectCubePreset,
  type Cube,
  type DialLevel,
  type PickerItem,
  type Snapshot,
  type WindowId,
} from "@cubespace/protocol";
import { bindWindow, unbind } from "./bind";
import { notify } from "./notice";
import type { Store } from "./store";

// 큐브를 돌려 고르기(셔틀 다이얼). 창 모드 큐브는 묶을 창을, AI 모드 큐브는 전환 목록의 프리셋을 고른다.
// 돌려 둔 동안 core가 칸을 넘기고, 0으로 세우면 1 s 뒤 확정한다(그 안에 다시 돌리면 0을 지나 방향을 바꾼 것, 12/01).
// 스냅샷 초안을 고치는 함수와 넘기기 · 확정 타이머(attachPicker)로 나뉜다.

// 단계 크기별 한 칸 간격(ms): 조금(±1)은 1 s, 많이(±2)는 0.5 s
export const STEP_MS = { 1: 1000, 2: 500 } as const;
export const CONFIRM_MS = 1000; // 0으로 세운 뒤 확정까지
export const DIAL_QUIET_MS = 2500; // 넘기는 중 다이얼 소식이 이만큼 없으면 취소(큐브는 1 s마다 되풀이, 둘을 잃으면 끊긴 것)
export const NONE = "none"; // 묶지 않음 줄

const scopeFor = (c: Cube, usage: string) => {
  const current = c.settings[c.current];
  return current?.usage === usage ? current.stage : "all";
};

const settingId = (x: { usage: string; stage: string }) => `${x.usage}|${x.stage}`;

// 고르기 후보가 될 수 있는 창(소유자는 따지지 않는다). 패드 그림도 같은 거르기를 쓴다
export function pickable(s: Snapshot, w: Snapshot["windows"][number]): boolean {
  const r = s.settings.rules;
  return (w.status === "linked" || w.status === "minimized") && !(r.topSkip && w.top) && !r.skipApps.includes(w.app);
}

// 묶을 수 있는 창(s.windows 순서) + 맨 끝 묶지 않음
// 창 자리(winLink geometry). 최소화했거나 모르면 undefined
export type RectOf = (hwnd: WindowId) => [number, number, number, number] | undefined;

export function windowItems(s: Snapshot, c: Cube, rectOf?: RectOf): PickerItem[] {
  const items = s.windows
    .filter((w) => pickable(s, w) && (w.owner === null || w.owner === c.name))
    .map((w) => {
      const rect = rectOf?.(w.id);
      return { id: w.id, title: w.title || w.app, sub: w.app, app: w.app, ...(rect && { rect }) };
    });
  return [...items, { id: NONE, title: "묶지 않음", sub: "" }];
}

// 전환 목록의 줄마다 한 줄. 실행 가능한 단계 구성이 남아 있는 프리셋만 담는다
export function usageItems(s: Snapshot, c: Cube): PickerItem[] {
  const rows = s.usages.filter((u) => inRotation(s, u) && hasRunnableStages(s.frames, u));
  return (rows.some((u) => u.listOrder !== undefined) ? orderedPresets(rows) : rows).map((u) => {
    const stage = scopeFor(c, u.id);
    return { id: settingId({ usage: u.id, stage }), title: u.name, sub: settingLabel(u, stage) };
  });
}

const itemsOf = (s: Snapshot, c: Cube, kind: "window" | "usage", rectOf?: RectOf) =>
  kind === "window" ? windowItems(s, c, rectOf) : usageItems(s, c);

const stepMs = (level: Exclude<DialLevel, 0>) => STEP_MS[Math.abs(level) as 1 | 2];

// 큐브의 다이얼 단계가 바뀌었다. 확정은 여기서 하지 않고 0으로 세운 뒤 1 s가 지나면 step이 한다
export function dial(s: Snapshot, mac4: string, level: DialLevel, now: number, rectOf?: RectOf): void {
  const c = s.cubes.find((x) => x.mac4 === mac4);
  // 살짝 뜬(바닥 스위치가 떨어진) 큐브는 고르지 않는다: 들면 고르기를 취소한다(12/01)
  if (!c || c.link === "down" || !c.xy || c.state === "lifted") return;
  const p = s.picker;
  if (p?.slot === c.slot) {
    // 단계가 바뀌면 그때부터 새 간격(0이면 확정까지 1 s)으로 센다. 같은 단계가 다시 와도 박자는 그대로 둔다
    if (p.level === level) return;
    p.level = level;
    p.until = now + (level === 0 ? CONFIRM_MS : stepMs(level));
    return;
  }
  // 목록이 닫혀 있거나 다른 큐브 것이면 0은 아무 일도 아니다(다른 큐브를 돌리다 되돌린 것)
  if (level === 0) return;
  // 한 번에 한 큐브의 목록만 뜬다. 열기만 하고 강조는 지금 묶인 창 · 지금 세팅에서 시작한다
  s.picker = null;
  const kind = c.mode === "window" ? "window" : "usage";
  const items = itemsOf(s, c, kind, rectOf);
  if (items.length < 2 && !(kind === "usage" && items.length && !c.settings[c.current])) {
    // 창: 묶지 않음 말고 후보가 없다. 세팅: 고를 것이 하나 이하
    notify(s, c.slot, kind === "window" ? "noWindows" : items.length ? "oneSetting" : "noSettings", now);
    return;
  }
  s.notice = null;
  const set = c.settings[c.current];
  const cur = kind === "window" ? c.window : set && settingId(set);
  const at = items.findIndex((i) => i.id === cur);
  s.picker = { slot: c.slot, kind, items, index: Math.max(0, at), level, until: now + stepMs(level) };
}

// 시각이 지났으면 단계 방향으로 한 칸 넘긴다(끝에서 반대쪽으로). 0으로 세워 둔 채 지났으면 확정한다(commit과 같은 값)
export function step(s: Snapshot, now: number): WindowId | null {
  const p = s.picker;
  if (!p || now < p.until) return null;
  if (p.level === 0) return commit(s);
  p.index = (p.index + (p.level > 0 ? 1 : p.items.length - 1)) % p.items.length;
  p.until = now + stepMs(p.level);
  return null;
}

// 목록을 연 뒤 사라졌거나 조건을 잃은 줄을 뺀다. 후보를 바꾸는 store.change 안에서 부른다
export function prune(s: Snapshot): void {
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
    p.index = at; // 앞 줄이 빠져도 강조는 같은 줄에 남는다
  } else {
    // 강조 줄 자신이 빠지면 남은 다음 줄(끝이었으면 마지막 줄)로 옮긴다. 넘기는 박자는 그대로 둔다.
    // 전환 목록 current를 옮기는 규칙(filterSettings)과 같아야 지금 줄을 강조하던 목록이 지금 줄에 남는다
    p.index = Math.min(before, Math.max(0, p.items.length - 1));
  }
  // 창: 묶지 않음만 남음, 세팅: 하나 이하
  if (p.items.length < 2 && !(p.kind === "usage" && p.items.length && !c.settings[c.current])) s.picker = null;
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
    const u = s.usages.find((u) => settingId({ usage: u.id, stage: scopeFor(c, u.id) }) === id);
    if (u) selectCubePreset(s, c, u.id);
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

// picker.until마다 타이머 하나를 걸고, 울리면 한 칸 넘기거나(0이면) 확정한다. minimize = 확정으로 내릴 앞 창에 최소화를 시킨다
export function attachPicker(store: Store, minimize: (hwnd: WindowId) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let armed: number | null = null;

  function fire() {
    const p = store.get().picker;
    if (!p) return;
    // 아직 다음 칸 시각 전이면(타이머가 Date.now보다 조금 일찍 울릴 수 있다) 남은 만큼 다시 건다
    const left = p.until - Date.now();
    if (left > 0) {
      clearTimeout(timer);
      timer = setTimeout(fire, left);
      return;
    }
    let hwnd = null as WindowId | null;
    store.change((s) => (hwnd = step(s, Date.now())));
    if (hwnd) minimize(hwnd);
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
