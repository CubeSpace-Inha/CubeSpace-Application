import {
  cellOf,
  DEFAULT_FRAMES,
  DEFAULT_PREFS,
  frameInfos,
  linesFromRects,
  ninthRect,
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
    frames: frameInfos(DEFAULT_FRAMES),
    usages: [],
    aiTemplates: [],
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
    monitor: { no: 1, count: 0, work: null },
    discovered: [],
    pairing: null,
    picker: null,
    notice: null,
    account: { state: "off", plan: null },
    cloud: { on: false, share: false },
    winIssue: null,
    led: { scenes: {}, apps: {} },
    ledSync: [],
  };
}

// 배치에 들 자격이 있는 큐브: 패드가 자리를 보냄 · 창 모드면 켜져 있는 창을 맡음, AI 모드면 그것만으로(칸에 AI 창이 뜬다).
// 빛이 보이는 동안은 무선이 끊겨도 남는다. 이미 배치된 큐브가 앞이라 다섯째를 놓아도 넷은 그대로.
// 먼저 든 큐브는 칸 주인(mac4)으로 가린다: 칸 열쇠는 모드를 바꾸면 바뀐다.
// 3 × 3 고르기 중(pick wait · choosing)인 큐브는 뺀다. 1/9에 둔(placed) 큐브는 안 보이던 다른 큐브보다 앞선다
export function placeable(s: Snapshot): Snapshot["cubes"] {
  const held = new Set(Object.values(s.split?.owner ?? {}));
  // 이미 나눈 칸의 주인이 먼저(4개 제한은 그대로: 새로 1/9가 된 다섯째가 기존 배정을 밀어내지 않는다),
  // 그다음 1/9에 둔 큐브, 나머지 순(각 무리 안은 슬롯 순 그대로)
  const rank = (c: Snapshot["cubes"][number]) => (held.has(c.mac4) ? 0 : c.pick === "placed" ? 1 : 2);
  return s.cubes
    .filter((c) => c.xy)
    .filter((c) => c.pick !== "wait" && c.pick !== "choosing")
    .filter((c) => c.mode === "ai" || s.windows.some((w) => w.id === c.window && w.status === "linked"))
    .sort((a, b) => rank(a) - rank(b));
}

// 배치 계기(놓기 · 옮기기 · 빼기 · 모드 전환 · 묶기 · 풀기)로 표시한 변경만 끝날 때 배치를 다시 계산한다.
// 배터리 · 목록 갱신 같은 다른 변경으로는 창이 움직이지 않는다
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

// 패드 위 큐브의 칸(창 모드는 켜진 창, AI 모드는 ai:<mac4>)을 규칙대로 나눈다(4개까지). 나눈 모양의 선과 칸을 고정한 큐브도 함께 돌려준다
// 1/9에 둔 큐브(pick placed)는 고정 사각형으로 layout에 남기고, 나누기 · 선 · 칸 주인은 나머지 큐브로만 계산한다
function arrange(s: Snapshot): Pick<Snapshot, "layout" | "split"> {
  const four = placedFour(s);
  const fixed = four.filter((c) => c.pick === "placed");
  const placed = four.filter((c) => c.pick !== "placed");
  const rects = splitRects(placed as { xy: [number, number] }[], s.settings.rules);
  const auto = placed.map((c, i): Placement => {
    const [x, y, w, h] = rects[i]!;
    return { window: cellOf(c)!, rect: [x, y, x + w, y + h] };
  });
  const owner = Object.fromEntries(placed.map((c) => [cellOf(c)!, c.mac4]));
  // 1/9 창은 나누기 창 뒤(목록 끝)에 둔다
  const layout = [...auto, ...fixed.map((c): Placement => ({ window: cellOf(c)!, rect: ninthRect(c.pickZone ?? 0) }))];
  return { layout, split: auto.length ? { lines: linesFromRects(auto), owner } : null };
}

export function computeLayout(s: Snapshot): Placement[] {
  return arrange(s).layout;
}

// 배치에 드는 큐브인가(5번째 큐브 · 안 묶인 창 모드 큐브는 움직여도 배치를 건드리지 않는다)
export function inLayout(s: Snapshot, c: Cube): boolean {
  return placedFour(s).some((o) => o.slot === c.slot);
}

// 같은 창을 같은 큐브가 맡고 있으면 밀어서 정한 경계선을 계속 쓴다.
export function hasCurrentSplit(s: Snapshot): boolean {
  const four = placedFour(s);
  const fixed = four.filter((c) => c.pick === "placed");
  const placed = four.filter((c) => c.pick !== "placed");
  const owner = s.split?.owner ?? {};
  // 나누기 칸이 아닌 배치 항목은 지금 1/9 큐브들의 창과 같아야 한다(낡은 1/9 항목이 남지 않게)
  const rest = s.layout.map((p) => p.window).filter((w) => !(w in owner));
  const same = rest.length === fixed.length && fixed.every((c) => rest.includes(cellOf(c)!));
  if (!s.split) return !placed.length && same;
  return placed.length === Object.keys(owner).length && placed.every((c) => owner[cellOf(c)!] === c.mac4) && same;
}

// 놓인 큐브가 움직이면 나누기는 그대로 두고 그 큐브 앞면이 닿는 선만 옮긴다. 선을 쥔 큐브가 아니면 false(새로 나눠야 한다)
export function pushLines(s: Snapshot, c: Cube, xy: [number, number]): boolean {
  const sp = s.split;
  const key = cellOf(c);
  if (!sp || !key || sp.owner[key] !== c.mac4 || !c.xy) return false;
  // 배치에 드는 큐브가 나눌 때와 달라졌으면(저전압으로 풀림 등) 이번 움직임이 새로 나누는 계기다
  if (!hasCurrentSplit(s)) return false;
  // 끊긴 큐브는 위치를 몰라 못 막는다(배정과는 무관)
  const blockers = s.cubes.filter((o) => o.slot !== c.slot && o.xy && o.link === "up").map((o) => o.xy!);
  let limited: number | null = null;
  const mine: number[] = [];
  sp.lines.forEach((l, i) => {
    const dir = l.before.includes(key) ? 1 : l.after.includes(key) ? -1 : 0;
    if (!dir) return;
    mine.push(i);
    // 중심이 자기 쪽에 있고 선 쪽으로 움직일 때만 민다. 아니면 선도 한계 표시도 그대로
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

// 모드를 바꾼 큐브(c, 바꾸기 전 칸 열쇠 from)가 칸을 지키면(배치에 드는 큐브가 그대로면) 그 큐브의 열쇠만 바꾼다.
// 칸 · 선 자리는 그대로 두고 다시 나누지 않는다. 바꿨으면 true(아니면 부르는 쪽이 다시 나눈다)
export function renameCell(s: Snapshot, c: Cube, from: string | null): boolean {
  const sp = s.split;
  const to = cellOf(c);
  if (!sp || !from || !to || sp.owner[from] !== c.mac4) return false;
  const now = placedFour(s).filter((o) => o.pick !== "placed"); // 1/9 큐브는 나누기 칸이 아니다
  const key = (o: Cube) => (o.slot === c.slot ? from : cellOf(o)!);
  if (now.length !== Object.keys(sp.owner).length || now.some((o) => sp.owner[key(o)] !== o.mac4)) return false;
  const swap = (k: string) => (k === from ? to : k);
  for (const p of s.layout) p.window = swap(p.window);
  sp.owner = Object.fromEntries(Object.entries(sp.owner).map(([k, v]) => [swap(k), v]));
  for (const l of sp.lines) {
    l.before = l.before.map(swap);
    l.after = l.after.map(swap);
  }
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
