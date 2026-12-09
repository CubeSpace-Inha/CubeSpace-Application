// 패드 센서 값(77칸, mV)에서 큐브 빛점을 찾아 프레임 사이로 따라간다. 순수 함수만 둔다.
export type Spot = { key: number; xy: [number, number]; peak: number; bornMs: number };
export type TrackerOpts = { onMv: number; offMv: number; joinMm: number; lostFrames: number; minGapCells: number };
export const DEFAULTS: TrackerOpts = { onMv: 100, offMv: 60, joinMm: 40, lostFrames: 3, minGapCells: 2 };

const ROWS = 7;
const COLS = 11;
const PITCH = 16.667;
const ORIGIN = 16.67;
const RISE_MS = 10000;
const STILL_MM = 2;
const NOISE_MV = 30; // 패드 실측에서 좁은 빛 옆 칸의 수 mV는 위치를 나타내지 않는다

export function sensorXy(r: number, c: number): [number, number] {
  return [ORIGIN + PITCH * c, ORIGIN + PITCH * r];
}

type Cand = { r: number; c: number; xy: [number, number]; peak: number };
type Live = Spot & { missed: number; holdUntil: number };
type Pair = { s: Live; c: Cand; d: number };

const cellOf = (xy: [number, number]) => [
  Math.min(ROWS - 1, Math.max(0, Math.round((xy[1] - ORIGIN) / PITCH))),
  Math.min(COLS - 1, Math.max(0, Math.round((xy[0] - ORIGIN) / PITCH))),
];

// 빛 세기가 거리 제곱에 반비례하는 꼴의 제곱이라 v^-1/2가 거리의 2차식이다: 봉우리 줄·열의 세 칸에 포물선을 맞춰 칸 사이 자리를 구한다.
// 가장자리 봉우리는 한쪽 이웃이 없어 안쪽으로 두 칸을 쓴다. 칸 단위 어긋남을 돌려준다.
function refine(at: (d: number) => number | undefined): number {
  // 잡음만 있는 이웃의 역제곱근이 반 칸 이동으로 커지는 것을 막는다.
  const neighbor = Math.max(at(-1) ?? 0, at(1) ?? 0);
  if (neighbor <= NOISE_MV) return 0;
  const k = at(-1) === undefined ? 1 : at(1) === undefined ? -1 : 0;
  const u = (d: number) => 1 / Math.sqrt(Math.max(at(d + k)!, 1));
  const a = u(-1);
  const b = u(0);
  const c = u(1);
  const den = a + c - 2 * b;
  if (den <= 0) return 0;
  const limit = (neighbor - NOISE_MV) / at(0)!;
  return Math.max(-limit, Math.min(limit, k + (a - c) / (2 * den)));
}

function findCands(diff: number[], o: TrackerOpts): Cand[] {
  const at = (r: number, c: number) => (r < 0 || r >= ROWS || c < 0 || c >= COLS ? undefined : diff[r * COLS + c]);
  const peaks: Cand[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const v = diff[r * COLS + c];
      if (v < o.offMv) continue;
      let top = true;
      for (let dr = -1; dr <= 1 && top; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const w = at(r + dr, c + dc);
          // 같은 값이면 앞 칸만 봉우리로 삼는다
          if (w !== undefined && (dr || dc) && (w > v || (w === v && (dr < 0 || (dr === 0 && dc < 0))))) {
            top = false;
            break;
          }
        }
      if (!top) continue;
      const [x, y] = sensorXy(r, c);
      const ox = refine((d) => at(r, c + d));
      const oy = refine((d) => at(r + d, c));
      peaks.push({ r, c, xy: [x + ox * PITCH, y + oy * PITCH], peak: v });
    }
  peaks.sort((a, b) => b.peak - a.peak);
  const kept: Cand[] = [];
  for (const p of peaks)
    if (kept.every((k) => Math.max(Math.abs(k.r - p.r), Math.abs(k.c - p.c)) >= o.minGapCells)) kept.push(p);
  return kept;
}

export function createTracker(opts: Partial<TrackerOpts> = {}) {
  const o: TrackerOpts = { ...DEFAULTS, ...opts };
  let bg: number[] | null = null;
  let last: number[] = [];
  let lastMs = 0;
  let nextKey = 1;
  let live: Live[] = [];

  const pub = (s: Live, seen: boolean) => ({
    key: s.key,
    xy: s.xy,
    peak: s.peak,
    bornMs: s.bornMs,
    seen,
    missed: s.missed,
  });

  function frame(ms: number, mv: number[]) {
    if (!bg) bg = mv.slice(); // 올려 둔 채 시작한 빛은 처음부터 배경
    const diff = mv.map((v, i) => v - bg![i]);
    const cands = findCands(diff, o);

    const pairs: Pair[] = [];
    for (const s of live)
      for (const c of cands) {
        const d = Math.hypot(s.xy[0] - c.xy[0], s.xy[1] - c.xy[1]);
        if (d <= o.joinMm) pairs.push({ s, c, d });
      }
    pairs.sort((a, b) => a.d - b.d);
    const seen = new Set<Live>();
    const used = new Map<Cand, Pair>();
    for (const pair of pairs) {
      if (seen.has(pair.s) || used.has(pair.c)) continue;
      seen.add(pair.s);
      used.set(pair.c, pair);
    }

    // 함께 밀면 앞 큐브의 옛 자리에는 뒤 큐브의 새 빛이 더 가까울 수 있다.
    // 짝이 끊긴 빛부터 빈 봉우리로 이어지는 대안을 찾되 정지한 큐브의 짝은 지킨다.
    function reconnect(s: Live, visited: Set<Cand>): boolean {
      for (const pair of pairs) {
        if (pair.s !== s || visited.has(pair.c)) continue;
        visited.add(pair.c);
        const owner = used.get(pair.c);
        if (owner && (owner.d <= STILL_MM || !reconnect(owner.s, visited))) continue;
        used.set(pair.c, pair);
        return true;
      }
      return false;
    }
    for (const s of live)
      if (!s.missed && !seen.has(s) && used.size < cands.length && reconnect(s, new Set())) seen.add(s);
    for (const { s, c } of used.values()) {
      s.xy = c.xy;
      s.peak = c.peak;
      s.missed = 0;
    }

    const born: Spot[] = [];
    for (const c of cands)
      if (!used.has(c) && c.peak >= o.onMv) {
        const s: Live = { key: nextKey++, xy: c.xy, peak: c.peak, bornMs: ms, missed: 0, holdUntil: 0 };
        live.push(s);
        seen.add(s);
        born.push({ key: s.key, xy: s.xy, peak: s.peak, bornMs: s.bornMs });
      }

    const lost: Spot[] = [];
    live = live.filter((s) => {
      if (seen.has(s)) return true;
      s.missed++;
      if (s.missed < o.lostFrames || ms < s.holdUntil) return true;
      lost.push({ key: s.key, xy: s.xy, peak: s.peak, bornMs: s.bornMs });
      return false;
    });

    // 배경: 내려가면 바로 따라가고, 올라가면 약 10 s 시정수로 따라가되 빛점 둘레는 올리지 않는다(가장자리 보정이 안쪽 두 칸까지 읽으므로 5 × 5)
    const keep = new Set<number>();
    const guard = [...live.map((s) => cellOf(s.xy)), ...cands.map((c) => [c.r, c.c])];
    for (const [r, c] of guard)
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++)
          if (r + dr >= 0 && r + dr < ROWS && c + dc >= 0 && c + dc < COLS) keep.add((r + dr) * COLS + c + dc);
    const k = 1 - Math.exp(-Math.max(0, ms - lastMs) / RISE_MS);
    for (let i = 0; i < mv.length; i++) {
      if (mv[i] < bg[i]) bg[i] = mv[i];
      else if (!keep.has(i)) bg[i] += (mv[i] - bg[i]) * k;
    }
    last = mv;
    lastMs = ms;

    return { spots: live.map((s) => pub(s, seen.has(s))), born, lost };
  }

  function hold(key: number, holdMs: number, nowMs: number) {
    const s = live.find((x) => x.key === key);
    if (s) s.holdUntil = nowMs + holdMs;
  }

  function absorb(key: number) {
    const s = live.find((x) => x.key === key);
    if (!s) return;
    live = live.filter((x) => x !== s);
    if (!bg) return;
    // 빛 꼬리가 3 × 3 밖에도 남으므로 5 × 5를 현재 값으로 덮는다
    const [r, c] = cellOf(s.xy);
    for (let dr = -2; dr <= 2; dr++)
      for (let dc = -2; dc <= 2; dc++)
        if (r + dr >= 0 && r + dr < ROWS && c + dc >= 0 && c + dc < COLS) {
          const i = (r + dr) * COLS + c + dc;
          bg[i] = Math.max(bg[i], last[i]);
        }
  }

  // 배경 없이 한 프레임의 빛 봉우리(가장 어두운 칸을 바닥으로). 시작할 때 이미 켜진 빛을 찾는 데 쓴다
  function peaks(mv: number[]): { xy: [number, number]; peak: number }[] {
    const floor = Math.min(...mv);
    return findCands(
      mv.map((v) => v - floor),
      o,
    )
      .filter((c) => c.peak >= o.onMv)
      .map((c) => ({ xy: c.xy, peak: c.peak }));
  }

  return { frame, hold, absorb, peaks, joinMm: o.joinMm };
}
