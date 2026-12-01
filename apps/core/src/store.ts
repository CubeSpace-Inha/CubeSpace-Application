import {
  DEFAULT_PREFS,
  linesFromRects,
  PAD_H,
  PAD_W,
  pushLine,
  rectsFromLines,
  splitRects,
  type Cube,
  type Placement,
  type Snapshot,
} from "@cubespace/protocol";

// 상태 한 장을 쥐고, 바뀌면 구독자에게 알린다. 상태를 쓰는 곳은 core뿐이다.

export function emptySnapshot(): Snapshot {
  return {
    pad: { session: "lost", fw: "", badSensors: [] },
    cubes: [],
    windows: [],
    layout: [],
    split: null,
    pushLimit: null,
    skills: [],
    usages: [],
    settings: {
      rules: {
        split2: "pos",
        split3: "big",
        split4: "grid",
        lift: "min",
        stayMm: 10,
        topSkip: true,
        skipApps: [],
        order: "recent",
      },
      prefs: { ...DEFAULT_PREFS },
      favs: [],
    },
    notices: [{ code: "padLost" }],
    monitor: { no: 1, count: 0 },
    pairing: null,
    picker: null,
    notice: null,
    account: { state: "off", plan: null },
  };
}

// 배치에 들 자격이 있는 큐브: 창 모드 · 패드가 자리를 보냄 · 켜져 있는 창을 맡음(AI 모드 큐브는 창을 기억만 한다).
// 빛이 보이는 동안은 무선이 끊겨도 남는다(스펙 6.7). 이미 배치된 큐브가 앞이라 다섯째를 놓아도 넷은 그대로
export function placeable(s: Snapshot): Snapshot["cubes"] {
  const shown = (c: Snapshot["cubes"][number]) => s.layout.some((p) => p.window === c.window);
  return s.cubes
    .filter((c) => c.mode === "window" && c.xy && c.window)
    .filter((c) => s.windows.some((w) => w.id === c.window && w.status === "linked"))
    .sort((a, b) => Number(shown(b)) - Number(shown(a)));
}

// 배치 계기(놓기 · 옮기기 · 빼기 · 모드 전환 · 묶기 · 풀기)로 표시한 변경만 끝날 때 배치를 다시 계산한다.
// 배터리 · 목록 갱신 같은 다른 변경으로는 창이 움직이지 않는다(스펙 6.7)
const dirty = new WeakSet<Snapshot>();
export function relayout(s: Snapshot): void {
  dirty.add(s);
}

// 고른 넷은 슬롯 순서로 둔다(배치 줄 순서가 넣은 순서에 따라 흔들리지 않게)
function placedFour(s: Snapshot): Cube[] {
  return placeable(s)
    .slice(0, 4)
    .sort((a, b) => a.slot - b.slot);
}

// 패드 위에 있고 창이 켜져 있는 큐브의 창을 규칙대로 나눈다(4개까지). 나눈 모양의 선과 칸을 고정한 큐브도 함께 돌려준다
function arrange(s: Snapshot): Pick<Snapshot, "layout" | "split"> {
  const placed = placedFour(s);
  const rects = splitRects(placed as { xy: [number, number] }[], s.settings.rules);
  const layout = placed.map((c, i): Placement => {
    const [x, y, w, h] = rects[i]!;
    return { window: c.window!, rect: [x, y, x + w, y + h] };
  });
  const owner = Object.fromEntries(placed.map((c) => [c.window!, c.mac4]));
  return { layout, split: layout.length ? { lines: linesFromRects(layout), owner } : null };
}

export function computeLayout(s: Snapshot): Placement[] {
  return arrange(s).layout;
}

// 배치에 드는 큐브인가(5번째 큐브 · AI 모드 · 안 묶인 큐브는 움직여도 배치를 건드리지 않는다)
export function inLayout(s: Snapshot, c: Cube): boolean {
  return placedFour(s).some((o) => o.slot === c.slot);
}

// 놓인 큐브가 움직이면 나누기는 그대로 두고 그 큐브 앞면이 닿는 선만 옮긴다. 선을 쥔 큐브가 아니면 false(새로 나눠야 한다)
export function pushLines(s: Snapshot, c: Cube, xy: [number, number]): boolean {
  const sp = s.split;
  if (!sp || !c.window || sp.owner[c.window] !== c.mac4 || !c.xy) return false;
  // 배치에 드는 큐브가 나눌 때와 달라졌으면(저전압으로 풀림 등) 이번 움직임이 새로 나누는 계기다
  const now = placedFour(s);
  if (now.length !== Object.keys(sp.owner).length || now.some((o) => sp.owner[o.window!] !== o.mac4)) return false;
  // 끊긴 큐브는 위치를 몰라 못 막는다(배정과는 무관)
  const blockers = s.cubes.filter((o) => o.slot !== c.slot && o.xy && o.link === "up").map((o) => o.xy!);
  let limited: number | null = null;
  const mine: number[] = [];
  sp.lines.forEach((l, i) => {
    const dir = l.before.includes(c.window!) ? 1 : l.after.includes(c.window!) ? -1 : 0;
    if (!dir) return;
    mine.push(i);
    // 시작 조건(6절): 중심이 자기 쪽에 있고 선 쪽으로 움직일 때만 민다. 아니면 선도 한계 표시도 그대로
    const [a, S] = l.axis === "x" ? [0, PAD_W] : [1, PAD_H];
    if ((c.xy![a]! / S - l.pos) * dir > 0 || (xy[a]! - c.xy![a]!) * dir <= 0) {
      // 옆으로만 움직여도 앞면이 아직 한계 밖이면 표시를 둔다(안 그러면 빨강 점멸이 깜빡인다)
      if (s.pushLimit?.line === i && pushLine(sp.lines, i, xy, dir, blockers).limited) limited ??= i;
      return;
    }
    const r = pushLine(sp.lines, i, xy, dir, blockers);
    l.pos = r.pos;
    if (r.limited) limited ??= i;
  });
  if (limited !== null) s.pushLimit = { line: limited };
  else if (s.pushLimit && mine.includes(s.pushLimit.line)) s.pushLimit = null;
  s.layout = rectsFromLines(s.layout, sp.lines);
  return true;
}

export type Store = ReturnType<typeof createStore>;

export function createStore(initial: Snapshot = emptySnapshot()) {
  let current = { ...initial, ...arrange(initial) };
  const listeners = new Set<(s: Snapshot, prev: Snapshot) => void>();

  function set(next: Snapshot) {
    const prev = current;
    current = dirty.has(next) ? { ...next, ...arrange(next), pushLimit: null } : next;
    for (const l of listeners) l(current, prev);
  }

  return {
    get: () => current,
    set,
    // 복사본을 고쳐 set한다
    change(fn: (s: Snapshot) => void) {
      const s = structuredClone(current);
      fn(s);
      set(s);
    },
    subscribe(fn: (s: Snapshot, prev: Snapshot) => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
}
