import type { Placement, Rules, SplitLine } from "./snapshot";

// 화면 나누기(시안 pad-home.html의 calc). 화면(PC 창 그림)과 core(실제 창 배치)가 같이 쓴다.

export const PAD_W = 200; // 패드 조작 영역(mm)
export const PAD_H = 400 / 3;
// 장치 추가 확인점(mm): 패드 가운데. 반경은 큐브 한 변(35 mm)보다 조금 크게
export const PAD_CHECK = { xy: [PAD_W / 2, PAD_H / 2] as [number, number], r: 20 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// 큐브 위치와 규칙으로 창 사각형 [x, y, w, h](0~1)
export function splitRects(list: { xy: [number, number] }[], rules: Rules): [number, number, number, number][] {
  const a = list.map((c, i) => ({
    i,
    nx: c.xy[0] / PAD_W,
    ny: c.xy[1] / PAD_H,
  }));
  const n = a.length;
  const by = (k: "nx" | "ny") => [...a].sort((p, q) => p[k] - q[k]);
  const R: [number, number, number, number][] = [];
  if (n === 1) R[0] = [0, 0, 1, 1];
  if (n === 2) {
    const [l, r] = by("nx") as [(typeof a)[0], (typeof a)[0]];
    const m = rules.split2 === "half" ? 0.5 : clamp((l.nx + r.nx) / 2, 0.3, 0.7);
    R[l.i] = [0, 0, m, 1];
    R[r.i] = [m, 0, 1 - m, 1];
  }
  if (n > 2 && (n === 3 ? rules.split3 : rules.split4) === "col")
    by("nx").forEach((c, k) => (R[c.i] = [k / n, 0, 1 / n, 1]));
  else if (n === 3) {
    const [l, ...rs] = by("nx") as [(typeof a)[0], (typeof a)[0], (typeof a)[0]];
    const [t, b] = rs.sort((p, q) => p.ny - q.ny) as [(typeof a)[0], (typeof a)[0]];
    const m = clamp((l.nx + (t.nx + b.nx) / 2) / 2, 0.3, 0.7);
    const my = clamp((t.ny + b.ny) / 2, 0.3, 0.7);
    R[l.i] = [0, 0, m, 1];
    R[t.i] = [m, 0, 1 - m, my];
    R[b.i] = [m, my, 1 - m, 1 - my];
  } else if (n === 4) {
    const s = by("ny");
    const [t0, t1] = s.slice(0, 2).sort((p, q) => p.nx - q.nx) as [(typeof a)[0], (typeof a)[0]];
    const [b0, b1] = s.slice(2).sort((p, q) => p.nx - q.nx) as [(typeof a)[0], (typeof a)[0]];
    const my = clamp((t0.ny + t1.ny + b0.ny + b1.ny) / 4, 0.3, 0.7);
    const mt = clamp((t0.nx + t1.nx) / 2, 0.3, 0.7);
    const mb = clamp((b0.nx + b1.nx) / 2, 0.3, 0.7);
    R[t0.i] = [0, 0, mt, my];
    R[t1.i] = [mt, 0, 1 - mt, my];
    R[b0.i] = [0, my, mb, 1 - my];
    R[b1.i] = [mb, my, 1 - mb, 1 - my];
  }
  return R;
}

// ---- 선 밀기: 나누기는 놓기 · 빼기 때만 새로 정하고, 놓인 뒤 큐브 움직임은 선만 옮긴다

export const CUBE_HALF = 17.5; // 큐브 한 변(35 mm)의 절반
const PUSH_RANGE: [number, number] = [0.3, 0.7];
const MIN_MM = 45; // 창 한 칸의 최소 폭 · 높이(큐브 한 변 + 여유, 배치 엔진 8절)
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
