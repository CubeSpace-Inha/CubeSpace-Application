import { describe, expect, it } from "vitest";
import { createHeadings, estimateHeading, type Deg } from "../src/heading";

// 결정적 난수(시험이 매번 같게)
function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

const T = 800;
const G = 9.80665; // mm/s² per mg

// 최소 저크 밀기: 위치 s(u), 가속도 s''(u)
const s = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5);
const s2 = (u: number) => (u <= 0 || u >= 1 ? 0 : 60 * u - 180 * u ** 2 + 120 * u ** 3);

function padFrames(dir: [number, number], mm: number) {
  const out: { ms: number; xy: [number, number] }[] = [];
  for (let ms = -200; ms <= T + 200; ms += 50) {
    const d = mm * s(ms / T);
    out.push({ ms: 1000 + ms, xy: [100 + dir[0] * d, 80 + dir[1] * d] });
  }
  return out;
}

type Opt = { deg: number; noiseDeg?: number; delay?: number; drop?: number; bias?: [number, number] };
function cubeSamples(dir: [number, number], mm: number, o: Opt) {
  const rnd = rng(7);
  const out: { ms: number; ax: number; ay: number }[] = [];
  for (let ms = -300; ms <= T + 300; ms += 40) {
    if (rnd() < (o.drop ?? 0)) continue;
    const k = (mm * s2(ms / T)) / (T / 1000) ** 2 / G;
    // 큐브 그림 축 벡터 = 패드 벡터를 시계 방향 deg만큼 거꾸로 돌린 것
    const a = ((-o.deg + (rnd() * 2 - 1) * (o.noiseDeg ?? 0)) * Math.PI) / 180;
    const px = dir[0] * k;
    const py = dir[1] * k;
    out.push({
      ms: 1000 + ms + (o.delay ?? 0) + Math.round(rnd() * 8 - 4),
      ax: px * Math.cos(a) - py * Math.sin(a) + (o.bias?.[0] ?? 0),
      ay: px * Math.sin(a) + py * Math.cos(a) + (o.bias?.[1] ?? 0),
    });
  }
  return out;
}

const RIGHT: [number, number] = [1, 0];

describe("estimateHeading", () => {
  it.each([0, 90, 180, 270] as Deg[])("오른쪽으로 40 mm 밀기, 큐브 %i도", (deg) => {
    expect(estimateHeading(padFrames(RIGHT, 40), cubeSamples(RIGHT, 40, { deg }))).toBe(deg);
  });

  it("밀기 방향이 달라도 같은 각도", () => {
    const dir: [number, number] = [0.6, -0.8];
    expect(estimateHeading(padFrames(dir, 40), cubeSamples(dir, 40, { deg: 90 }))).toBe(90);
  });

  it("큐브 가속도에 ±30° 잡음", () => {
    for (const deg of [0, 90, 180, 270] as Deg[])
      expect(estimateHeading(padFrames(RIGHT, 40), cubeSamples(RIGHT, 40, { deg, noiseDeg: 30 }))).toBe(deg);
  });

  it("60 ms 늦게 도착하고 샘플 20 % 빠짐", () => {
    for (const deg of [0, 90, 180, 270] as Deg[])
      expect(estimateHeading(padFrames(RIGHT, 40), cubeSamples(RIGHT, 40, { deg, delay: 60, drop: 0.2 }))).toBe(deg);
  });

  it("패드 기울기로 중력 0.1 g가 한쪽에 섞임", () => {
    for (const deg of [0, 90, 180, 270] as Deg[])
      expect(estimateHeading(padFrames(RIGHT, 40), cubeSamples(RIGHT, 40, { deg, bias: [100, 0] }))).toBe(deg);
  });

  it("10 mm만 밀면 null", () => {
    expect(estimateHeading(padFrames(RIGHT, 10), cubeSamples(RIGHT, 10, { deg: 90 }))).toBeNull();
  });

  it("움직임 없는 자료는 null", () => {
    expect(estimateHeading(padFrames(RIGHT, 0), cubeSamples(RIGHT, 0, { deg: 0 }))).toBeNull();
  });
});

describe("createHeadings", () => {
  it("도크 0, 시계 방향 두 번 180, 밀기 270", () => {
    const h = createHeadings();
    h.docked("A1:B2");
    expect(h.get("A1:B2")).toBe(0);
    h.turned("A1:B2", "cw");
    h.turned("A1:B2", "cw");
    expect(h.get("A1:B2")).toBe(180);
    h.pushed("A1:B2", 270);
    expect(h.get("A1:B2")).toBe(270);
    h.turned("A1:B2", "cw");
    expect(h.get("A1:B2")).toBe(0);
    h.turned("A1:B2", "ccw");
    expect(h.get("A1:B2")).toBe(270);
  });
});

// 잡음 있는 밀기: 틀린 칸으로 답하느니 null이어야 한다(null은 허용, 오답은 2 % 이하)
function gauss(r: () => number) {
  let x = 0;
  for (let i = 0; i < 6; i++) x += r();
  return (x - 3) / Math.sqrt(0.5);
}

function noisy(durMs: number, mm: number, deg: number, padN: number, cubeN: number, seed: number, still = false) {
  const r = rng(seed);
  const pad: { ms: number; xy: [number, number] }[] = [];
  for (let ms = -200; ms <= durMs + 200; ms += 50) {
    const d = mm * s(ms / durMs);
    pad.push({ ms: 1000 + ms, xy: [100 + d + padN * gauss(r), 80 + padN * gauss(r)] });
  }
  const cube: { ms: number; ax: number; ay: number }[] = [];
  const a = (-deg * Math.PI) / 180;
  for (let ms = -300; ms <= durMs + 300; ms += 40) {
    const k = still ? 0 : (mm * s2(ms / durMs)) / (durMs / 1000) ** 2 / G;
    cube.push({
      ms: 1000 + ms + Math.round(r() * 8 - 4),
      ax: k * Math.cos(a) + cubeN * gauss(r),
      ay: k * Math.sin(a) + cubeN * gauss(r),
    });
  }
  return estimateHeading(pad, cube);
}

describe("estimateHeading 잡음", () => {
  it.each([
    ["25 mm 2 s", 2000, 25],
    ["30 mm 1.5 s", 1500, 30],
    ["40 mm 0.8 s", 800, 40],
  ])("패드 1 mm·큐브 10 mg 잡음, %s: 오답 2 % 이하", (_n, dur, mm) => {
    let wrong = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const v = noisy(dur, mm, 90, 1, 10, seed);
      if (v !== null && v !== 90) wrong++;
    }
    expect(wrong).toBeLessThanOrEqual(4);
  });

  it("패드만 25 mm 움직이고 큐브는 가만히 있으면 null", () => {
    let spurious = 0;
    for (let seed = 1; seed <= 200; seed++) if (noisy(800, 25, 0, 1, 10, seed, true) !== null) spurious++;
    expect(spurious).toBeLessThanOrEqual(4);
  });

  it("같은 시각 빛점 프레임이 겹쳐도 null(유한하지 않은 값 거름)", () => {
    const pad = [
      { ms: 0, xy: [0, 0] },
      { ms: 0, xy: [10, 0] },
      { ms: 50, xy: [30, 0] },
      { ms: 100, xy: [50, 0] },
      { ms: 150, xy: [50, 0] },
    ] as { ms: number; xy: [number, number] }[];
    const cube = [
      { ms: 0, ax: 0, ay: 0 },
      { ms: 100, ax: 50, ay: 0 },
      { ms: 200, ax: 0, ay: 0 },
    ];
    expect(estimateHeading(pad, cube)).toBeNull();
  });
});
