import { describe, expect, it } from "vitest";
import { linesFromRects, PAD_H, PAD_W, pushLine, rectsFromLines, splitRects, type Placement, type Rules } from "../src";

const rules: Rules = {
  split2: "pos",
  split3: "big",
  split4: "grid",
  lift: "min",
  stayMm: 10,
  topSkip: true,
  skipApps: [],
  order: "recent",
};
// 큐브 위치(mm)로 나눈 배치. 창 이름은 a, b, c, d(입력 순서)
const place = (xys: [number, number][], r: Rules = rules): Placement[] =>
  splitRects(
    xys.map((xy) => ({ xy })),
    r,
  ).map(([x, y, w, h], i) => ({ window: "abcd"[i]!, rect: [x, y, x + w, y + h] }));

describe("linesFromRects", () => {
  it("둘: 세로선 하나", () => {
    expect(
      linesFromRects(
        place([
          [60, 60],
          [140, 60],
        ]),
      ),
    ).toEqual([{ axis: "x", pos: 0.5, span: [0, 1], before: ["a"], after: ["b"] }]);
  });

  it("셋(왼쪽 크게): 세로선 하나와 오른쪽 가로선 하나", () => {
    const lines = linesFromRects(
      place([
        [40, 60],
        [150, 30],
        [150, 100],
      ]),
    );
    expect(lines).toHaveLength(2);
    expect(lines).toContainEqual(
      expect.objectContaining({ axis: "x", span: [0, 1], before: ["a"], after: ["b", "c"] }),
    );
    expect(lines).toContainEqual(expect.objectContaining({ axis: "y", before: ["b"], after: ["c"] }));
  });

  it("넷(4칸): 위아래 세로선은 위치가 다르면 다른 선이고 가로선은 하나다", () => {
    const lines = linesFromRects(
      place([
        [50, 30],
        [150, 30],
        [80, 100],
        [180, 100],
      ]),
    );
    expect(lines.filter((l) => l.axis === "x")).toHaveLength(2);
    expect(lines.filter((l) => l.axis === "y")).toHaveLength(1);
  });
});

describe("rectsFromLines", () => {
  it("선 위치만 바꾸면 닿은 창의 변만 바뀐다", () => {
    const base = place([
      [40, 60],
      [150, 30],
      [150, 100],
    ]);
    const lines = linesFromRects(base).map((l) => (l.axis === "y" ? { ...l, pos: 0.6 } : l));
    const next = rectsFromLines(base, lines);
    expect(next[0]!.rect).toEqual(base[0]!.rect);
    expect(next[1]!.rect[3]).toBe(0.6);
    expect(next[2]!.rect[1]).toBe(0.6);
    expect(next[1]!.rect[0]).toBe(base[1]!.rect[0]);
  });
});

describe("pushLine", () => {
  const half = linesFromRects(
    place(
      [
        [60, 60],
        [140, 60],
      ],
      { ...rules, split2: "half" },
    ),
  );
  const x = (mm: number) => mm / PAD_W;

  it("앞면이 선을 넘기 전엔 그대로, 넘으면 앞면을 따라간다", () => {
    // 왼쪽 큐브 중심 80 mm: 앞면 97.5 mm < 선 100 mm
    expect(pushLine(half, 0, [80, 60], 1, [])).toEqual({ pos: 0.5, limited: false });
    const r = pushLine(half, 0, [90, 60], 1, []);
    expect(r.pos).toBeCloseTo(x(107.5));
    expect(r.limited).toBe(false);
  });

  it("오른쪽 큐브를 왼쪽으로 밀어도 같다", () => {
    expect(pushLine(half, 0, [120, 60], -1, [])).toEqual({ pos: 0.5, limited: false });
    expect(pushLine(half, 0, [110, 60], -1, []).pos).toBeCloseTo(x(92.5));
  });

  it("앞면이 물러나도 선은 따라 물러나지 않는다", () => {
    const pushed = [{ ...half[0]!, pos: 0.6 }];
    expect(pushLine(pushed, 0, [60, 60], 1, []).pos).toBe(0.6);
  });

  it("0.7을 넘기려 하면 0.7에서 멈추고 한계로 알린다", () => {
    expect(pushLine(half, 0, [150, 60], 1, [])).toEqual({ pos: 0.7, limited: true });
    expect(pushLine(half, 0, [50, 60], -1, [])).toEqual({ pos: 0.3, limited: true });
  });

  it("앞면이 2 mm 넘게 지나지 않으면 한계 표시가 아니다", () => {
    // 앞면 = 선 위치 + 1 mm 쯤 막혀 있다
    const r = pushLine(half, 0, [90, 60], 1, [[107.5 + 1 + 17.5, 60]]);
    expect(r.limited).toBe(false);
  });

  it("앞의 다른 큐브 중심 − 17.5 mm에서 막힌다", () => {
    const r = pushLine(half, 0, [110, 60], 1, [[140, 60]]);
    expect(r.pos).toBeCloseTo(x(140 - 17.5));
    expect(r.limited).toBe(true);
  });

  it("선 길이 밖의 큐브는 막지 않는다", () => {
    const grid = linesFromRects(
      place([
        [50, 30],
        [150, 30],
        [80, 100],
        [180, 100],
      ]),
    );
    const i = grid.findIndex((l) => l.axis === "x" && l.span[0] === 0);
    // 위 세로선(위 칸 구간)을 미는데, 아래 칸 큐브가 바로 앞에 있다
    const blocker: [number, number] = [125, grid[i]!.span[1] * PAD_H + 17.5 + 1];
    expect(pushLine(grid, i, [95, 30], 1, [blocker]).pos).toBeCloseTo(x(112.5));
    expect(pushLine(grid, i, [95, 30], 1, [[125, grid[i]!.span[1] * PAD_H]]).pos).toBeCloseTo(x(107.5));
  });

  it("옆 평행선과 최소 크기(45 mm) 안으로 겹치지 않게 막힌다", () => {
    const col = linesFromRects(
      place(
        [
          [20, 30],
          [100, 60],
          [180, 100],
        ],
        { ...rules, split3: "col" },
      ),
    );
    expect(pushLine(col, 0, [150, 60], 1, []).pos).toBeCloseTo(col[1]!.pos - 45 / PAD_W);
    expect(pushLine(col, 1, [50, 60], -1, []).pos).toBeCloseTo(col[0]!.pos + 45 / PAD_W);
  });
});

// CubeSpace-LayoutSimulator PadForm.cs ComputeGrid와 같은 규칙
describe("splitRects: 큐브 자리대로(LayoutSimulator)", () => {
  const rect = (xys: [number, number][]) => place(xys).map((p) => p.rect.map((v) => Math.round(v * 1000) / 1000));

  it("하나는 화면 전체", () => {
    expect(rect([[30, 30]])).toEqual([[0, 0, 1, 1]]);
  });

  it("둘: 경계는 두 큐브 중심의 가운데", () => {
    // x 40, 120 mm → 0.2, 0.6 → 경계 0.4
    expect(
      rect([
        [40, 60],
        [120, 60],
      ]),
    ).toEqual([
      [0, 0, 0.4, 1],
      [0.4, 0, 1, 1],
    ]);
  });

  it("셋: 왼쪽 1 + 오른쪽 위아래 2(열 먼저)", () => {
    const [a, b, c] = place([
      [40, 66],
      [160, 30],
      [160, 100],
    ]);
    expect(a!.rect[0]).toBe(0);
    expect(a!.rect[3]).toBe(1);
    expect(b!.rect[0]).toBeCloseTo(0.5);
    expect(b!.rect[3]).toBeCloseTo(c!.rect[1]);
    expect(c!.rect[3]).toBe(1);
  });

  it("셋: 위 2 + 아래 1은 줄 먼저가 더 잘 맞는다", () => {
    const [a, b, c] = place([
      [50, 30],
      [150, 30],
      [100, 105],
    ]);
    expect(a!.rect[1]).toBe(0);
    expect(b!.rect[1]).toBe(0);
    expect(c!.rect).toEqual([0, a!.rect[3], 1, 1]);
    expect(a!.rect[2]).toBeCloseTo(b!.rect[0]);
  });

  it("x 간격이 패드 너비의 15 % 이하면 같은 열로 묶는다", () => {
    // 0.25와 0.35는 한 열(위아래), 0.8은 다른 열
    const [a, b, c] = place([
      [50, 30],
      [70, 100],
      [160, 66],
    ]);
    expect(a!.rect[0]).toBe(0);
    expect(b!.rect[0]).toBe(0);
    expect(a!.rect[3]).toBeCloseTo(b!.rect[1]);
    expect(c!.rect[3]).toBe(1);
  });

  it("넷: 2 × 2", () => {
    const r = place([
      [50, 30],
      [150, 30],
      [50, 100],
      [150, 100],
    ]);
    expect(r.map((p) => p.rect.map((v) => Math.round(v * 100) / 100))).toEqual([
      [0, 0, 0.5, 0.49],
      [0.5, 0, 1, 0.49],
      [0, 0.49, 0.5, 1],
      [0.5, 0.49, 1, 1],
    ]);
  });
});
