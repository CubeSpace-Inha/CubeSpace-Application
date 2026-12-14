import type { Placement, Rules, SplitLine } from "./snapshot";

// 화면 나누기. 화면(PC 창 그림)과 core(실제 창 배치)가 같이 쓴다.

export const PAD_W = 200; // 패드 조작 영역(mm)
export const PAD_H = 400 / 3;
// 장치 추가 확인점(mm): 패드 가운데. 반경은 큐브 한 변(35 mm)보다 조금 크게
export const PAD_CHECK = { xy: [PAD_W / 2, PAD_H / 2] as [number, number], r: 20 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

type Rect = [number, number, number, number];

// ---- 3 × 3 칸: 패드 위 xy(mm)가 든 칸 0~8(zy * 3 + zx)과 그 칸에 맡길 화면 사각형 [x0, y0, x1, y1](정규화).
// 가운데는 화면 전체, 변은 그쪽 절반, 꼭짓점은 그쪽 4분의 1
export function zoneAt(xy: [number, number]): number {
  const zx = clamp(Math.floor((xy[0] / PAD_W) * 3), 0, 2);
  const zy = clamp(Math.floor((xy[1] / PAD_H) * 3), 0, 2);
  return zy * 3 + zx;
}

export function zoneRect(zone: number): Rect {
  // 열 · 줄마다 0 = 왼쪽 · 위 절반, 1 = 전체, 2 = 오른쪽 · 아래 절반
  const span = (z: number): [number, number] => (z === 0 ? [0, 1 / 2] : z === 2 ? [1 / 2, 1] : [0, 1]);
  const [x0, x1] = span(zone % 3);
  const [y0, y1] = span(Math.floor(zone / 3));
  return [x0, y0, x1, y1];
}

type Pt = { i: number; nx: number; ny: number };

// ---- 큐브 자리대로 나누기(CubeSpace-LayoutSimulator PadForm.cs ComputeGrid와 같은 규칙)
// 열 먼저(x가 가까운 큐브끼리 열, 열 안을 y로)와 줄 먼저(y가 가까운 큐브끼리 줄, 줄 안을 x로)를 둘 다 만들고,
// 큐브 중심과 그 칸 중심 거리의 합이 작은 쪽을 고른다. 같으면 열 먼저.

// 같은 열 · 줄로 볼지 가르는 간격(그 축 길이 대비 비율). 이보다 벌어지면 새 열 · 줄
export const GROUP_GAP = 0.15;

// 정렬된 중심들 → 경계 [0, 이웃 중심의 가운데 …, 1]
function bounds(centers: number[]): number[] {
  const b = [0];
  for (let k = 1; k < centers.length; k++) b.push((centers[k - 1]! + centers[k]!) / 2);
  b.push(1);
  return b;
}

// outer 축으로 무리를 묶고 무리 안을 inner 축으로 나눈다. 돌려주는 R은 입력 순서(i) 자리에 둔다
function gridBy(a: Pt[], outer: "nx" | "ny"): Rect[] {
  const inner = outer === "nx" ? "ny" : "nx";
  const groups: Pt[][] = [];
  let prev: number | null = null;
  for (const p of [...a].sort((p, q) => p[outer] - q[outer])) {
    if (prev === null || p[outer] - prev > GROUP_GAP) groups.push([]);
    groups.at(-1)!.push(p);
    prev = p[outer];
  }
  const ob = bounds(groups.map((g) => g.reduce((s, p) => s + p[outer], 0) / g.length));
  const R: Rect[] = [];
  groups.forEach((g, gi) => {
    const cells = [...g].sort((p, q) => p[inner] - q[inner]);
    const ib = bounds(cells.map((p) => p[inner]));
    cells.forEach((p, k) => {
      const [o0, o1, n0, n1] = [ob[gi]!, ob[gi + 1]!, ib[k]!, ib[k + 1]!];
      R[p.i] = outer === "nx" ? [o0, n0, o1 - o0, n1 - n0] : [n0, o0, n1 - n0, o1 - o0];
    });
  });
  return R;
}

const misfit = (a: Pt[], R: Rect[]) =>
  a.reduce((s, p) => {
    const [x, y, w, h] = R[p.i]!;
    return s + Math.hypot(p.nx - (x + w / 2), p.ny - (y + h / 2));
  }, 0);

export function gridRects(a: Pt[]): Rect[] {
  const cols = gridBy(a, "nx");
  const rows = gridBy(a, "ny");
  return misfit(a, rows) < misfit(a, cols) - 1e-6 ? rows : cols;
}

// 큐브 위치와 규칙으로 창 사각형 [x, y, w, h](0~1)
// 기본은 큐브 자리대로(gridRects). 설정에서 고른 고정 모양(2개 반반 · 3/4개 세로 칸)만 따로 둔다
export function splitRects(list: { xy: [number, number] }[], rules: Rules): Rect[] {
  const a: Pt[] = list.map((c, i) => ({
    i,
    nx: clamp(c.xy[0] / PAD_W, 0, 1),
    ny: clamp(c.xy[1] / PAD_H, 0, 1),
  }));
  const n = a.length;
  const by = (k: "nx" | "ny") => [...a].sort((p, q) => p[k] - q[k]);
  const R: Rect[] = [];
  if (n === 2 && rules.split2 === "half") {
    const [l, r] = by("nx") as [Pt, Pt];
    R[l.i] = [0, 0, 0.5, 1];
    R[r.i] = [0.5, 0, 0.5, 1];
    return R;
  }
  if (n > 2 && (n === 3 ? rules.split3 : rules.split4) === "col") {
    by("nx").forEach((c, k) => (R[c.i] = [k / n, 0, 1 / n, 1]));
    return R;
  }
  return n ? gridRects(a) : R;
}

// ---- 선 밀기: 나누기는 놓기 · 빼기 때만 새로 정하고, 놓인 뒤 큐브 움직임은 선만 옮긴다

export const CUBE_HALF = 17.5; // 큐브 한 변(35 mm)의 절반
const PUSH_RANGE: [number, number] = [0.3, 0.7];
const MIN_MM = 45; // 창 한 칸의 최소 폭 · 높이(큐브 한 변 + 여유)
const LIMIT_MM = 2; // 앞면이 선을 이만큼 넘게 지나 있으면 한계 표시
const EPS = 1e-9;

// 배치 사각형에서 안쪽 경계선을 뽑는다. 같은 값의 변이라도 이어지지 않으면 다른 선이고, 끝이 맞닿으면 한 선이다
export function linesFromRects(rects: Placement[]): SplitLine[] {
  const lines: SplitLine[] = [];
  for (const axis of ["x", "y"] as const) {
    const [lo, hi, plo, phi] = axis === "x" ? ([0, 2, 1, 3] as const) : ([1, 3, 0, 2] as const);
    const poss = [...new Set(rects.map((r) => r.rect[lo]).filter((v) => v > EPS && v < 1 - EPS))];
    for (const pos of poss) {
      const edge = (k: number) => rects.filter((r) => Math.abs(r.rect[k] - pos) < EPS);
      const side = new Map<Placement, number>(); // 변을 맞댄 창끼리 같은 번호
      let n = 0;
      for (const a of edge(lo))
        for (const b of edge(hi)) {
          if (Math.min(a.rect[phi], b.rect[phi]) - Math.max(a.rect[plo], b.rect[plo]) < -EPS) continue;
          const [ga, gb] = [side.get(a), side.get(b)];
          const g = ga ?? gb ?? n++;
          for (const [k, v] of side) if (v === ga || v === gb) side.set(k, g);
          side.set(a, g);
          side.set(b, g);
        }
      for (const g of new Set(side.values())) {
        const group = [...side].filter(([, v]) => v === g).map(([r]) => r);
        lines.push({
          axis,
          pos,
          span: [Math.min(...group.map((r) => r.rect[plo])), Math.max(...group.map((r) => r.rect[phi]))],
          before: group.filter((r) => Math.abs(r.rect[hi] - pos) < EPS).map((r) => r.window),
          after: group.filter((r) => Math.abs(r.rect[lo] - pos) < EPS).map((r) => r.window),
        });
      }
    }
  }
  return lines;
}

// 처음 사각형(base)에 선 위치를 입힌다. 선에 닿은 창의 변만 바뀐다
export function rectsFromLines(base: Placement[], lines: SplitLine[]): Placement[] {
  const out = base.map((p) => ({ window: p.window, rect: [...p.rect] as Placement["rect"] }));
  for (const l of lines) {
    const [lo, hi] = l.axis === "x" ? [0, 2] : [1, 3];
    for (const p of out) {
      if (l.before.includes(p.window)) p.rect[hi] = l.pos;
      if (l.after.includes(p.window)) p.rect[lo] = l.pos;
    }
  }
  return out;
}

// 큐브(중심 cubeXy mm)가 dir 방향으로 i번 선을 밀었을 때의 선 위치. 앞면이 선을 넘을 때만 따라가고 물러나지는 않는다.
// blockers = 놓인 다른 큐브 중심. 미는 쪽 앞의 것이 선 구간 안이면 중심 − 17.5 mm에서 막는다
export function pushLine(
  lines: SplitLine[],
  i: number,
  cubeXy: [number, number],
  dir: 1 | -1,
  blockers: [number, number][],
): { pos: number; limited: boolean } {
  const l = lines[i]!;
  const [a, p, S, P] = l.axis === "x" ? [0, 1, PAD_W, PAD_H] : [1, 0, PAD_H, PAD_W];
  const front = cubeXy[a]! + dir * CUBE_HALF;
  let limit = dir === 1 ? PUSH_RANGE[1] * S : PUSH_RANGE[0] * S;
  for (const o of blockers) {
    const inSpan = o[p]! >= l.span[0] * P - CUBE_HALF && o[p]! <= l.span[1] * P + CUBE_HALF;
    if (!inSpan || (o[a]! - cubeXy[a]!) * dir <= 0) continue;
    limit = dir === 1 ? Math.min(limit, o[a]! - CUBE_HALF) : Math.max(limit, o[a]! + CUBE_HALF);
  }
  // 이 선의 창과 칸을 같이 쓰는 앞쪽 평행선은 최소 크기만큼 앞에서 막는다
  for (const m of lines) {
    if (
      m === l ||
      m.axis !== l.axis ||
      ![...m.before, ...m.after].some((w) => l.before.includes(w) || l.after.includes(w))
    )
      continue;
    if ((m.pos - l.pos) * dir <= 0) continue;
    limit = dir === 1 ? Math.min(limit, m.pos * S - MIN_MM) : Math.max(limit, m.pos * S + MIN_MM);
  }
  const L0 = l.pos * S;
  const pos = dir === 1 ? Math.max(L0, Math.min(front, limit)) : Math.min(L0, Math.max(front, limit));
  return { pos: pos / S, limited: (front - pos) * dir > LIMIT_MM };
}
