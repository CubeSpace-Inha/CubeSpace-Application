import { describe, expect, it } from "vitest";
import { createTracker, DEFAULTS, sensorXy } from "../src/tracker";

// 센서마다 peak / (1 + (d/18)^2)^2 (빛이 떨어지는 꼴)
function synth(xys: [number, number][], peak = 500): number[] {
  const mv: number[] = [];
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 11; c++) {
      const [sx, sy] = sensorXy(r, c);
      let v = 0;
      for (const [x, y] of xys) v += peak / (1 + (Math.hypot(sx - x, sy - y) / 18) ** 2) ** 2;
      mv.push(v);
    }
  return mv;
}
const dark = synth([]);
const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe("sensorXy", () => {
  it("(r, c) → (16.67 + 16.667c, 16.67 + 16.667r)", () => {
    expect(sensorXy(0, 0)).toEqual([16.67, 16.67]);
    expect(sensorXy(3, 5)[0]).toBeCloseTo(100, 1);
    expect(sensorXy(6, 10)[1]).toBeCloseTo(116.67, 1);
  });
});

describe("빛점 찾기", () => {
  it("센서 (3,5) 바로 위 → 자리 오차 1 mm 이하", () => {
    const t = createTracker();
    t.frame(0, dark);
    const p = sensorXy(3, 5);
    const r = t.frame(50, synth([p]));
    expect(r.born).toHaveLength(1);
    expect(dist(r.spots[0].xy, p)).toBeLessThanOrEqual(1);
  });

  it("센서 사이 자리도 오차 1 mm 이하", () => {
    for (const p of [
      [25, 25],
      [41.7, 33.3],
      [70, 52],
      [33.3, 100.5],
      [120.1, 41],
    ] as [number, number][]) {
      const t = createTracker();
      t.frame(0, dark);
      const r = t.frame(50, synth([p]));
      expect(r.spots).toHaveLength(1);
      expect(dist(r.spots[0].xy, p)).toBeLessThanOrEqual(1);
    }
  });

  it("35 mm 떨어진 두 빛 → 따로 둘", () => {
    const t = createTracker();
    t.frame(0, dark);
    const r = t.frame(
      50,
      synth([
        [60, 60],
        [95, 60],
      ]),
    );
    expect(r.spots).toHaveLength(2);
    expect(r.born).toHaveLength(2);
  });

  it("70 mV는 새 빛이 아니고, 있던 빛은 60 mV 아래로 내려가야 놓는다", () => {
    const t = createTracker();
    t.frame(0, dark);
    expect(t.frame(50, synth([sensorXy(3, 4)], 70)).born).toHaveLength(0);
    const a = t.frame(100, synth([sensorXy(3, 4)], 500));
    expect(a.born).toHaveLength(1);
    for (let i = 1; i <= 6; i++) {
      const r = t.frame(100 + 50 * i, synth([sensorXy(3, 4)], 70));
      expect(r.spots).toHaveLength(1);
      expect(r.spots[0].seen).toBe(true);
      expect(r.lost).toHaveLength(0);
    }
  });
});

describe("따라가기", () => {
  it("3프레임 없으면 lost, 2프레임이면 아님", () => {
    const t = createTracker();
    t.frame(0, dark);
    t.frame(50, synth([[60, 60]]));
    expect(t.frame(100, dark).lost).toHaveLength(0);
    expect(t.frame(150, dark).lost).toHaveLength(0);
    const r = t.frame(200, synth([[60, 60]]));
    expect(r.born).toHaveLength(0);
    expect(r.spots[0].seen).toBe(true);
    t.frame(250, dark);
    t.frame(300, dark);
    const l = t.frame(350, dark);
    expect(l.lost).toHaveLength(1);
    expect(l.spots).toHaveLength(0);
  });

  it("프레임마다 10 mm 이동 → 같은 key, 50 mm 점프 → born, 옛 빛은 3프레임 뒤 lost", () => {
    const t = createTracker();
    t.frame(0, dark);
    const first = t.frame(50, synth([[30, 60]]));
    const key = first.spots[0].key;
    for (let i = 1; i <= 5; i++) {
      const r = t.frame(50 + 50 * i, synth([[30 + 10 * i, 60]]));
      expect(r.spots).toHaveLength(1);
      expect(r.spots[0].key).toBe(key);
      expect(r.born).toHaveLength(0);
    }
    const j = t.frame(350, synth([[130, 60]]));
    expect(j.born).toHaveLength(1);
    expect(j.born[0].key).not.toBe(key);
    t.frame(400, synth([[130, 60]]));
    const l = t.frame(450, synth([[130, 60]]));
    expect(l.lost.map((s) => s.key)).toEqual([key]);
  });

  it("두 큐브를 간격 그대로 밀면 앞 큐브가 지나간 자리에 가까워져도 각각 같은 빛을 따라간다", () => {
    const t = createTracker();
    t.frame(0, dark);
    const lights = (dx: number) =>
      synth([
        [50 + dx, 60],
        [100 + dx, 60],
      ]);
    const before = t.frame(50, lights(0)).spots.sort((a, b) => a.xy[0] - b.xy[0]);
    expect(before).toHaveLength(2);
    for (const dx of [30, 60]) {
      const next = t.frame(50 + dx * 2, lights(dx));
      expect(next.born).toHaveLength(0);
      expect(next.lost).toHaveLength(0);
      for (const [i, spot] of before.entries()) {
        const current = next.spots.find((s) => s.key === spot.key)!;
        expect(current.seen).toBe(true);
        expect(dist(current.xy, [50 + 50 * i + dx, 60])).toBeLessThan(3);
      }
    }
  });

  it("한 빛이 사라지면서 다른 빛이 생겨도 제자리에 있는 이웃의 자리는 빼앗지 않는다", () => {
    const t = createTracker();
    t.frame(0, dark);
    const spots = (left: number, right: number) =>
      synth([
        [left, 60],
        [right, 60],
      ]);
    const initial = t.frame(50, spots(50, 88)).spots;
    const fixed = initial.find((spot) => spot.xy[0] > 70)!;
    const next = t.frame(100, spots(88, 126));
    expect(next.born).toHaveLength(1);
    expect(dist(next.spots.find((spot) => spot.key === fixed.key)!.xy, [88, 60])).toBeLessThan(2);
  });

  it("hold 중에 빛이 꺼져도 lost 없음, 끝나면 lost", () => {
    const t = createTracker();
    t.frame(0, dark);
    const key = t.frame(50, synth([[60, 60]])).spots[0].key;
    t.hold(key, 600, 50);
    for (let i = 1; i <= 8; i++) {
      const r = t.frame(50 + 50 * i, dark);
      expect(r.lost).toHaveLength(0);
      expect(r.spots[0].seen).toBe(false);
    }
    expect(t.frame(500, dark).spots).toHaveLength(1);
    expect(t.frame(700, dark).lost).toHaveLength(1);
  });
});

describe("배경", () => {
  it("absorb 뒤 그 빛은 spots에서 빠지고 born도 안 된다", () => {
    const t = createTracker();
    t.frame(0, dark);
    const lit = synth([[60, 60]], 2000);
    const key = t.frame(50, lit).spots[0].key;
    t.absorb(key);
    for (let i = 1; i <= 4; i++) {
      const r = t.frame(50 + 50 * i, lit);
      expect(r.spots).toHaveLength(0);
      expect(r.born).toHaveLength(0);
    }
  });

  it("큐브를 올린 채 시작하면 빛점 없음, 꺼졌다 켜지면 born", () => {
    const t = createTracker();
    const lit = synth([[60, 60]]);
    expect(t.frame(0, lit).spots).toHaveLength(0);
    expect(t.frame(50, lit).spots).toHaveLength(0);
    t.frame(100, dark);
    expect(t.frame(150, dark).spots).toHaveLength(0);
    expect(t.frame(200, lit).born).toHaveLength(1);
  });

  it("오래 켜져 있는 빛은 배경으로 올라가지 않는다", () => {
    const t = createTracker();
    t.frame(0, dark);
    t.frame(50, synth([[60, 60]]));
    let r = t.frame(50, synth([[60, 60]]));
    for (let i = 1; i <= 400; i++) r = t.frame(50 + 50 * i, synth([[60, 60]]));
    expect(r.spots).toHaveLength(1);
    expect(r.lost).toHaveLength(0);
  });

  it("기본값", () => {
    expect(DEFAULTS).toEqual({ onMv: 100, offMv: 60, joinMm: 40, lostFrames: 3, minGapCells: 2 });
  });
});

describe("가만히 있는 빛", () => {
  it("모서리·가장자리·가운데에서 30 s 동안 0.5 mm 넘게 밀리지 않는다", () => {
    const spots = [
      sensorXy(0, 0),
      sensorXy(0, 10),
      sensorXy(6, 0),
      sensorXy(6, 10),
      sensorXy(0, 5),
      sensorXy(3, 10),
      [20, 25],
      sensorXy(3, 5),
    ] as [number, number][];
    for (const p of spots) {
      const t = createTracker();
      t.frame(0, dark);
      const lit = synth([p]);
      let r = t.frame(50, lit);
      const start = r.spots[0].xy;
      for (let ms = 100; ms <= 30000; ms += 50) {
        r = t.frame(ms, lit);
        expect(r.spots).toHaveLength(1);
        expect(dist(r.spots[0].xy, start)).toBeLessThanOrEqual(0.5);
      }
    }
  });
});
