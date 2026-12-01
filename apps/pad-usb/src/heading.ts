// 밀 때 패드가 본 빛점 가속도와 큐브 IMU 가속도의 각도 차로 큐브가 돌아간 각도를 낸다(명세 6.5). 순수 함수만 둔다.
export type Deg = 0 | 90 | 180 | 270; // 위에서 볼 때 시계 방향으로 돌아간 각도

// 규약: 패드는 X 오른쪽·Y 사용자 쪽(아래), 큐브 그림 축도 0°에서 같은 방향(x 그림 오른쪽, y 그림 아래).
// IMU 축 → 그림 축은 swap(x·y 맞바꿈) 뒤 flip(부호 뒤집기). 실측 전이라 처음은 모두 false, 틀리면 여기만 고친다.
export const CUBE_AXES = { flipX: false, flipY: false, swap: false };

const MIN_MOVE_MM = 20;
const MIN_PAD_ACC = 100; // mm/s², 봉우리 크기(밀지 않은 구간이 평균을 깎아서)
const MIN_CUBE_ACC = 15; // mg, 봉우리 크기
const MIN_COHERENCE = 0.5; // 두 가속도 모양이 닮은 정도(0~1). 잡음끼리는 이보다 훨씬 낮다
const MAX_LAG_MS = 100;
const LAG_STEP_MS = 10;
const HALF_WINDOW_MS = 75; // 빛점 가속도의 3프레임 평균과 같은 폭

type V = [number, number];
type Sample = { ms: number; v: V };

function padAcc(pad: { ms: number; xy: V }[]): Sample[] {
  const vel = pad.slice(1).map((p, i) => {
    const dt = (p.ms - pad[i]!.ms) / 1000;
    return { ms: (p.ms + pad[i]!.ms) / 2, v: [(p.xy[0] - pad[i]!.xy[0]) / dt, (p.xy[1] - pad[i]!.xy[1]) / dt] as V };
  });
  const acc: Sample[] = [];
  for (let i = 1; i < vel.length; i++) {
    const dt = (vel[i]!.ms - vel[i - 1]!.ms) / 1000;
    acc.push({ ms: pad[i]!.ms, v: [(vel[i]!.v[0] - vel[i - 1]!.v[0]) / dt, (vel[i]!.v[1] - vel[i - 1]!.v[1]) / dt] });
  }
  // 3프레임 평균: 두 번 차분이 키우는 좌표 떨림을 줄인다
  return acc.map((a, i) => {
    const w = acc.slice(Math.max(0, i - 1), i + 2);
    return {
      ms: a.ms,
      v: [w.reduce((s, x) => s + x.v[0], 0) / w.length, w.reduce((s, x) => s + x.v[1], 0) / w.length],
    };
  });
}

function toCubeFrame(a: { ax: number; ay: number }): V {
  let [x, y] = CUBE_AXES.swap ? [a.ay, a.ax] : [a.ax, a.ay];
  if (CUBE_AXES.flipX) x = -x;
  if (CUBE_AXES.flipY) y = -y;
  return [x, y];
}

const mean = (vs: V[]): V => [
  vs.reduce((s, v) => s + v[0], 0) / vs.length,
  vs.reduce((s, v) => s + v[1], 0) / vs.length,
];

// 지연 lag마다 같은 시각의 쌍을 모아 평균(중력 섞임·기울기)을 뺀 뒤 외적·내적 합을 낸다.
function correlate(
  pa: Sample[],
  cube: Sample[],
  lag: number,
): { dot: number; cross: number; pm: number; cm: number; norm: number } | null {
  const ps: V[] = [];
  const cs: V[] = [];
  for (const p of pa) {
    const near = cube.filter((c) => Math.abs(c.ms - (p.ms + lag)) <= HALF_WINDOW_MS);
    if (near.length) {
      ps.push(p.v);
      cs.push(mean(near.map((c) => c.v)));
    }
  }
  if (ps.length < 4) return null;
  const pm = mean(ps);
  const cm = mean(cs);
  let dot = 0;
  let cross = 0;
  let pSum = 0;
  let cSum = 0;
  let pSq = 0;
  let cSq = 0;
  ps.forEach((p, i) => {
    const px = p[0] - pm[0];
    const py = p[1] - pm[1];
    const cx = cs[i]![0] - cm[0];
    const cy = cs[i]![1] - cm[1];
    dot += cx * px + cy * py;
    cross += cx * py - cy * px;
    pSum = Math.max(pSum, Math.hypot(px, py));
    cSum = Math.max(cSum, Math.hypot(cx, cy));
    pSq += px * px + py * py;
    cSq += cx * cx + cy * cy;
  });
  return { dot, cross, pm: pSum, cm: cSum, norm: Math.sqrt(pSq * cSq) };
}

export function estimateHeading(
  pad: { ms: number; xy: [number, number] }[],
  cube: { ms: number; ax: number; ay: number }[],
): Deg | null {
  if (pad.length < 4 || cube.length < 2) return null;
  const moved = Math.max(...pad.map((p) => Math.hypot(p.xy[0] - pad[0]!.xy[0], p.xy[1] - pad[0]!.xy[1])));
  if (moved < MIN_MOVE_MM) return null;
  const pa = padAcc(pad);
  const cs = cube.map((c) => ({ ms: c.ms, v: toCubeFrame(c) }));
  // 큐브 쪽이 늦게 도착하므로 빛점 시각보다 lag만큼 뒤의 큐브 값과 맞춘다. 방향과 무관하게 상관 크기가 큰 지연을 고른다.
  let best: { dot: number; cross: number; pm: number; cm: number; norm: number } | null = null;
  for (let lag = 0; lag <= MAX_LAG_MS; lag += LAG_STEP_MS) {
    const r = correlate(pa, cs, lag);
    if (r && (!best || Math.hypot(r.dot, r.cross) > Math.hypot(best.dot, best.cross))) best = r;
  }
  if (!best || best.pm < MIN_PAD_ACC || best.cm < MIN_CUBE_ACC) return null;
  if (Math.hypot(best.dot, best.cross) < MIN_COHERENCE * best.norm) return null;
  // 큐브 쪽 벡터를 패드 쪽으로 돌리는 각(Y가 아래라 양수가 시계 방향)
  const theta = Math.atan2(best.cross, best.dot);
  if (!Number.isFinite(theta)) return null;
  return ((((Math.round(theta / (Math.PI / 2)) % 4) + 4) % 4) * 90) as Deg;
}

export function createHeadings() {
  const deg = new Map<string, Deg>();
  const set = (id: string, d: number) => deg.set(id, (((d % 360) + 360) % 360) as Deg);
  return {
    docked: (id: string) => set(id, 0),
    turned: (id: string, dir: "cw" | "ccw") => set(id, (deg.get(id) ?? 0) + (dir === "cw" ? 90 : -90)),
    pushed: (id: string, d: Deg) => set(id, d),
    get: (id: string): Deg => deg.get(id) ?? 0,
  };
}
