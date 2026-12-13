import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { relayout } from "../src/store";
import { bindPlaced, settle, A, B, C_OFF_PAD, D_DOWN, rig } from "./rig";

// 놓인 큐브를 움직이면 선만 옮기고, 놓기 · 빼기 때만 나누기를 새로 정한다

type R = Awaited<ReturnType<typeof rig>>;
let r: R;

beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
});
afterEach(() => vi.useRealTimers());

const rect = (w: string) => r.store.get().layout.find((p) => p.window === w)!.rect;
const move = (id: string, xy: [number, number]) => r.pad.send("cube", { id, xy });
const lines = () => r.store.get().split!.lines;

describe("큐브 둘(반반 아님: A 40, B 150 → 선 0.475)", () => {
  it("스냅샷에 선과 선을 고정한 큐브가 담긴다", () => {
    expect(lines()).toEqual([{ axis: "x", pos: 0.475, span: [0, 1], before: ["w1"], after: ["w2"] }]);
    expect(r.store.get().split!.owner).toEqual({ w1: A, w2: B });
    expect(r.store.get().pushLimit).toBeNull();
  });

  it("앞면이 선을 넘기 전엔 그대로, 넘으면 앞면을 따라간다", () => {
    move(A, [60, 60]); // 앞면 77.5 mm = 0.3875 < 0.475 (새로 나누면 0.525가 된다)
    expect(rect("w1")).toEqual([0, 0, 0.475, 1]);
    move(A, [90, 60]); // 앞면 107.5 mm = 0.5375 (새로 나누면 0.6이 된다)
    expect(rect("w1")).toEqual([0, 0, 0.5375, 1]);
    expect(rect("w2")).toEqual([0.5375, 0, 1, 1]);
    expect(r.win.sent("applyLayout").at(-1)!.items).toContainEqual({ hwnd: "w2", rect: [0.5375, 0, 1, 1] });
  });

  it("오른쪽 큐브를 왼쪽으로 밀어도 같다", () => {
    move(B, [140, 60]); // 앞면 122.5 mm = 0.6125 > 0.475, 아직 선 뒤
    expect(rect("w1")).toEqual([0, 0, 0.475, 1]);
    move(B, [110, 60]); // 앞면 92.5 mm = 0.4625
    expect(rect("w2")).toEqual([0.4625, 0, 1, 1]);
  });

  it("왼쪽 큐브가 오른쪽 큐브를 지나쳐도 창 순서는 그대로다", () => {
    move(A, [160, 60]);
    expect(rect("w1")).toEqual([0, 0, 0.7, 1]);
    expect(rect("w2")).toEqual([0.7, 0, 1, 1]);
  });

  it("0.7에서 멈추고 한계를 알리며, 다시 물러서면 한계가 사라진다", () => {
    move(A, [150, 60]);
    expect(rect("w1")[2]).toBe(0.7);
    expect(r.store.get().pushLimit).toEqual({ line: 0 });
    move(A, [100, 60]); // 앞면 117.5 mm < 0.7(140 mm), 선은 물러나지 않는다
    expect(rect("w1")[2]).toBe(0.7);
    expect(r.store.get().pushLimit).toBeNull();
  });

  it("큐브를 빼면 남은 창이 채우고, 다른 자리에 놓으면 나누기를 새로 정한다", () => {
    move(A, [90, 60]);
    move(A, null as never);
    expect(r.store.get().layout.map((p) => p.window)).toEqual(["w2"]);
    expect(rect("w2")).toEqual([0, 0, 1, 1]);
    move(A, [90, 60]);
    expect(rect("w1")).toEqual([0, 0, 0.6, 1]); // (90 + 150) / 2 / 200
    expect(lines()[0]!.pos).toBe(0.6);
  });
});

describe("큐브 셋 · 넷", () => {
  it("셋: 위 큐브가 가로선만 밀고 세로선은 그대로다", () => {
    move(B, [150, 40]);
    move(C_OFF_PAD, [150, 120]); // w3에 묶인다(settle 뒤 오른쪽 아래 칸이 되고 가로선 0.6)
    expect(r.cube(C_OFF_PAD).window).toBe("w3");
    settle(r.store); // 3 × 3 고르기를 마친 것으로 본다
    const before = lines();
    const w1Before = rect("w1");
    expect(before).toHaveLength(2);
    move(B, [150, 75]); // 앞면 92.5 mm / 133.3 = 0.694 > 가로선 0.6
    const after = lines();
    expect(after.find((l) => l.axis === "y")!.pos).toBeCloseTo(92.5 / (400 / 3));
    expect(after.find((l) => l.axis === "x")).toEqual(before.find((l) => l.axis === "x"));
    expect(rect("w1")).toEqual(w1Before);
    expect(rect("w2")[3]).toBeCloseTo(0.69375);
    expect(rect("w3")[1]).toBeCloseTo(0.69375);
  });

  // 위 A(50, 30)·B(150, 30), 아래 C(60, 100)·D(130, 100): 위 세로선 0.5, 아래 세로선 0.475
  async function four() {
    move(A, [50, 30]);
    move(B, [150, 30]);
    move(C_OFF_PAD, [60, 100]);
    settle(r.store);
    r.store.change((s) => {
      s.windows.find((w) => w.id === "w4")!.status = "linked";
      bindPlaced(s, s.cubes[3]!, "w4");
    });
    move(D_DOWN, [130, 100]);
    expect(r.store.get().layout).toHaveLength(4);
  }

  it("넷: 앞의 같은 줄 큐브 중심 − 17.5 mm에서 막힌다", async () => {
    await four();
    move(A, [125, 30]); // 앞면 142.5 mm, B 중심 150 − 17.5 = 132.5 mm
    expect(rect("w1")[2]).toBeCloseTo(132.5 / 200);
    expect(r.store.get().pushLimit).toEqual({ line: expect.any(Number) });
  });

  it("넷: 선 길이 밖의 큐브는 막지 않는다", async () => {
    await four();
    move(A, [112, 30]); // 앞면 129.5 mm. 아래 D(130, 100)가 구간 밖이라 막지 않는다
    expect(rect("w1")[2]).toBeCloseTo(129.5 / 200);
    expect(r.store.get().pushLimit).toBeNull();
  });
});

describe("배치에 들지 않는 큐브와 시작 조건", () => {
  // AI 모드 큐브는 패드 위면 칸을 차지하므로(아래 AI 칸 시험), 배치에 들지 않는 큐브는 안 묶인 창 모드 큐브로 본다
  it("배치에 들지 않는 큐브(안 묶인 창 모드)를 움직이거나 놓아도 민 선 · 창 순서는 그대로다", () => {
    r.store.change((s) => void (s.settings.rules.skipApps = ["메모장"])); // C 밑의 메모장(w3)에 묶이지 않게
    move(C_OFF_PAD, [100, 120]);
    expect(r.cube(C_OFF_PAD).window).toBeNull();
    move(A, [160, 60]);
    const pushed = r.store.get().layout;
    expect(rect("w1")).toEqual([0, 0, 0.7, 1]);
    move(C_OFF_PAD, [104, 120]);
    expect(r.store.get().layout).toEqual(pushed);
    move(C_OFF_PAD, null as never);
    move(C_OFF_PAD, [110, 120]);
    expect(r.store.get().layout).toEqual(pushed);
  });

  it("AI 칸을 쥔 큐브를 밀어도 선이 움직인다(창 어댑터에는 창 칸만 간다)", async () => {
    await r.api.setMode(1, "ai");
    move(B, [110, 60]); // 앞면 92.5 mm = 0.4625
    expect(rect("w1")).toEqual([0, 0, 0.4625, 1]);
    expect(rect("ai:A2:F1")).toEqual([0.4625, 0, 1, 1]);
    expect(lines()).toEqual([{ axis: "x", pos: 0.4625, span: [0, 1], before: ["w1"], after: ["ai:A2:F1"] }]);
    expect(r.win.sent("applyLayout").at(-1)!.items).toEqual([{ hwnd: "w1", rect: [0, 0, 0.4625, 1] }]);
  });

  it("세로 3칸: 선은 옆 선과 최소 크기(45 mm)를 남기고 막힌다", () => {
    r.store.change((s) => {
      s.settings.rules.split3 = "col";
      relayout(s);
    });
    move(A, [20, 30]);
    move(B, [40, 100]);
    move(C_OFF_PAD, [180, 60]);
    settle(r.store);
    expect(lines().map((l) => l.pos)).toEqual([expect.closeTo(1 / 3), expect.closeTo(2 / 3)]);
    move(C_OFF_PAD, [80, 60]);
    for (const p of r.store.get().layout) expect(p.rect[2] - p.rect[0]).toBeGreaterThanOrEqual(45 / 200 - 1e-9);
  });

  // A·B를 패드에서 빼고 차례로 놓아 원하는 자리로 나눈다
  const resplit = (a: [number, number], b: [number, number]) => {
    move(B, null as never);
    move(A, null as never);
    move(A, a);
    move(B, b);
  };

  it("중심이 자기 쪽 밖에 있는 큐브는 선을 밀지 않고 한계 표시도 없다", () => {
    resplit([20, 60], [50, 100]); // 선 0.3(60 mm), B 중심 50 mm는 선 앞쪽
    const pos = lines()[0]!.pos;
    move(B, [49, 100]);
    expect(lines()[0]!.pos).toBe(pos);
    expect(r.store.get().pushLimit).toBeNull();
  });

  it("앞면이 선에 걸려 놓인 큐브가 옆으로만 움직이면 선은 그대로다", () => {
    resplit([95, 60], [100, 60]); // 선 97.5 mm, A 앞면 112.5 mm
    const pos = lines()[0]!.pos;
    move(A, [95, 70]);
    expect(lines()[0]!.pos).toBe(pos);
    move(A, [94, 70]); // 선에서 멀어지는 움직임도 밀지 않는다
    expect(lines()[0]!.pos).toBe(pos);
  });
});

describe("한계 표시 유지", () => {
  it("한계에 걸린 큐브가 옆으로만 움직이거나 살짝 물러서도 앞면이 선에서 2 mm 넘게 앞이면 표시를 둔다", () => {
    move(A, [150, 60]);
    expect(r.store.get().pushLimit).toEqual({ line: 0 }); // 선 0.7(140 mm), 앞면 167.5 mm
    move(A, [150, 70]); // 옆으로만
    expect(r.store.get().pushLimit).toEqual({ line: 0 });
    move(A, [140, 70]); // 앞면 157.5 mm, 아직 2 mm 넘게 앞
    expect(r.store.get().pushLimit).toEqual({ line: 0 });
    move(A, [120, 70]); // 앞면 137.5 mm, 선 안쪽
    expect(r.store.get().pushLimit).toBeNull();
  });
});
