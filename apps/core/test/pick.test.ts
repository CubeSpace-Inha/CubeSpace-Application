import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ninthRect, PAD_H, PAD_W, zoneAt } from "@cubespace/protocol";
import { bindWindow, release, switchMode, unbind } from "../src/bind";
import { relayout } from "../src/store";
import { A, B, rig } from "./rig";

// 3×3 고르기 상태(pick) 큐브는 자동 나누기에서 빠지고, 확정한 1/9 큐브는 고정 자리로 남는다

type R = Awaited<ReturnType<typeof rig>>;
type Snap = ReturnType<R["store"]["get"]>;
let r: R;

beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
});
afterEach(() => vi.useRealTimers());

const rect = (w: string) => r.store.get().layout.find((p) => p.window === w)?.rect;
const set = (fn: (s: Snap) => void) =>
  r.store.change((s) => {
    fn(s);
    relayout(s);
  });
const move = (id: string, xy: [number, number]) => r.pad.send("cube", { id, xy });
const placed = (s: Snap, i = 0) =>
  Object.assign(s.cubes[i]!, { pick: "placed", pickZone: 2, pickFrom: [40, 60] as [number, number] });
const NINTH = [2 / 3, 0, 1, 1 / 3];

describe("칸 계산", () => {
  it("ninthRect · zoneAt", () => {
    expect(ninthRect(5)).toEqual([2 / 3, 1 / 3, 1, 2 / 3]);
    expect(ninthRect(0)).toEqual([0, 0, 1 / 3, 1 / 3]);
    expect(zoneAt([PAD_W - 1, 0])).toBe(2);
    expect(zoneAt([0, PAD_H - 1])).toBe(6);
    expect(zoneAt([PAD_W + 50, PAD_H + 50])).toBe(8);
    expect(zoneAt([-5, -5])).toBe(0);
  });
});

describe("묶으면 wait", () => {
  it("묶은 큐브는 pick = wait, layout에서 빠진다(전체 화면으로 가지 않는다)", () => {
    set((s) => {
      unbind(s, s.cubes[1]!);
      bindWindow(s, s.cubes[1]!, "w3");
    });
    expect(r.cube(B).pick).toBe("wait");
    expect(r.cube(B).pickFrom).toEqual(r.cube(B).xy);
    expect(rect("w3")).toBeUndefined();
    expect(rect("w1")).toEqual([0, 0, 1, 1]); // 남은 A가 화면을 채운다
  });

  it("패드 밖에서 묶으면 pickFrom은 없다", () => {
    set((s) => bindWindow(s, s.cubes[2]!, "w3"));
    expect(r.cube("A2:F2").pick).toBe("wait");
    expect(r.cube("A2:F2").pickFrom).toBeUndefined();
  });

  it("맞바꿈으로 창을 받은 다른 큐브는 pick이 그대로다", () => {
    set((s) => bindWindow(s, s.cubes[0]!, "w2")); // A가 B의 창을 가져가고 B는 w1을 받는다
    expect(r.cube(A).pick).toBe("wait");
    expect(r.cube(B).pick).toBeUndefined();
  });

  it("unbind · release · AI 모드로 바꾸면 pick 관련 필드가 사라진다", () => {
    const gone = () => {
      expect(r.cube(A)).not.toHaveProperty("pick");
      expect(r.cube(A)).not.toHaveProperty("pickZone");
      expect(r.cube(A)).not.toHaveProperty("pickFrom");
    };
    set((s) => (placed(s), void unbind(s, s.cubes[0]!)));
    gone();
    set((s) => (bindWindow(s, s.cubes[0]!, "w1"), placed(s), release(s, s.cubes[0]!)));
    gone();
    set((s) => (bindWindow(s, s.cubes[0]!, "w1"), placed(s), void switchMode(s, s.cubes[0]!, "ai")));
    gone();
  });
});

describe("1/9 큐브", () => {
  it("1/9 창은 고정 자리, 다른 큐브는 화면 전체", () => {
    set((s) => placed(s));
    expect(rect("w1")).toEqual(NINTH);
    expect(rect("w2")).toEqual([0, 0, 1, 1]);
    expect(r.store.get().split!.owner).toEqual({ w2: B });
    expect(r.store.get().split!.lines).toEqual([]);
  });

  it("다른 큐브를 움직여도 1/9 창 자리는 그대로", () => {
    set((s) => placed(s));
    move(B, [100, 100]);
    expect(rect("w1")).toEqual(NINTH);
    set(() => {});
    expect(rect("w1")).toEqual(NINTH);
    expect(rect("w2")).toEqual([0, 0, 1, 1]);
  });

  it("wait · choosing 큐브는 layout에서 빠진다", () => {
    set((s) => Object.assign(s.cubes[0]!, { pick: "choosing", pickZone: 4 }));
    expect(rect("w1")).toBeUndefined();
    expect(rect("w2")).toEqual([0, 0, 1, 1]);
  });
});

describe("다섯째 큐브", () => {
  // AI 모드 큐브는 창 없이 배치에 든다. A = 1/9, B · C · D = 자동 나누기, E = 다섯째
  const ai = (i: number, xy: [number, number]) => set((s) => Object.assign(s.cubes[i]!, { mode: "ai", link: "up", xy }));

  it("1/9 큐브가 먼저 있고 다섯째를 마지막에 놓아도 1/9 창이 남는다", () => {
    set((s) => placed(s));
    ai(2, [30, 110]);
    ai(3, [100, 110]);
    expect(rect("w1")).toEqual(NINTH);
    ai(4, [170, 110]);
    expect(rect("w1")).toEqual(NINTH);
    expect(r.store.get().layout).toHaveLength(4);
  });

  it("넷이 놓인 뒤 한 큐브가 1/9로 확정되고 다섯째가 놓여도 1/9 창이 남는다", () => {
    ai(2, [30, 110]);
    ai(3, [100, 110]);
    ai(4, [170, 110]);
    set((s) => placed(s));
    expect(rect("w1")).toEqual(NINTH);
    expect(r.store.get().layout).toHaveLength(4);
    move(B, [100, 60]);
    expect(rect("w1")).toEqual(NINTH);
  });

  it("다섯째가 이미 있던 상태에서 1/9가 확정돼도 1/9 창이 남는다", () => {
    ai(2, [30, 110]);
    ai(3, [100, 110]);
    ai(4, [170, 110]);
    ai(5, [100, 30]); // 다섯째(A · B · C · D가 먼저)
    expect(rect("w1")).toBeDefined();
    set((s) => placed(s, 1)); // B가 1/9
    expect(rect("w2")).toEqual(NINTH);
  });

  it("1/9 큐브가 다섯째보다 슬롯이 뒤여도 밀리지 않는다(놓는 순서 둘)", () => {
    // A · B를 패드에서 빼 칸 주인을 비운 뒤 시작한다. F(슬롯 5)가 1/9, A~E 다섯이 자동 나누기 후보
    const clear = () => {
      move(A, null as never);
      move(B, null as never);
    };
    // 1) 1/9 큐브가 먼저
    clear();
    ai(5, [170, 30]);
    set((s) => placed(s, 5));
    for (const [i, xy] of [[0, [20, 30]], [1, [60, 30]], [2, [100, 30]], [3, [140, 30]], [4, [100, 110]]] as const)
      ai(i, [...xy]);
    expect(r.store.get().layout.map((p) => p.window)).toContain("ai:A2:F5");
    expect(r.store.get().layout).toHaveLength(4);
    expect(rect("ai:A2:F5")).toEqual(NINTH);
  });

  it("1/9 큐브(슬롯 5)가 다섯 큐브가 놓인 뒤에 확정돼도 남는다", () => {
    move(A, null as never);
    move(B, null as never);
    for (const [i, xy] of [[0, [20, 30]], [1, [60, 30]], [2, [100, 30]], [3, [140, 30]], [4, [100, 110]]] as const)
      ai(i, [...xy]);
    ai(5, [170, 30]);
    set((s) => placed(s, 5));
    expect(rect("ai:A2:F5")).toEqual(NINTH);
    expect(r.store.get().layout).toHaveLength(4);
  });

  it("넷이 이미 나뉜 뒤 슬롯이 더 뒤인 큐브가 1/9로 확정되면 그 창이 들고 전체는 넷이다", () => {
    ai(2, [30, 110]);
    ai(3, [100, 110]); // A · B · C · D가 칸 주인
    expect(r.store.get().layout).toHaveLength(4);
    ai(5, [170, 30]);
    expect(rect("ai:A2:F5")).toBeUndefined(); // 다섯째
    set((s) => placed(s, 5));
    expect(rect("ai:A2:F5")).toEqual(NINTH);
    expect(r.store.get().layout).toHaveLength(4);
  });
});
