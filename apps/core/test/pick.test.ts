import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAD_H, PAD_W, zoneAt, zoneRect } from "@cubespace/protocol";
import { bindWindow, release, switchMode, unbind } from "../src/bind";
import { hasCurrentSplit, relayout } from "../src/store";
import { padCells } from "../src/display";
import { A, B, bindPlaced, rig } from "./rig";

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
const NINTH = [1 / 2, 0, 1, 1 / 2]; // 오른쪽 위 꼭짓점 = 4분할 오른쪽 위

describe("칸 계산", () => {
  it("zoneRect: 가운데 전체, 변은 그쪽 절반, 꼭짓점은 4분할 · zoneAt", () => {
    expect(zoneRect(4)).toEqual([0, 0, 1, 1]);
    expect(zoneRect(1)).toEqual([0, 0, 1, 1 / 2]);
    expect(zoneRect(7)).toEqual([0, 1 / 2, 1, 1]);
    expect(zoneRect(3)).toEqual([0, 0, 1 / 2, 1]);
    expect(zoneRect(5)).toEqual([1 / 2, 0, 1, 1]);
    expect(zoneRect(0)).toEqual([0, 0, 1 / 2, 1 / 2]);
    expect(zoneRect(2)).toEqual([1 / 2, 0, 1, 1 / 2]);
    expect(zoneRect(6)).toEqual([0, 1 / 2, 1 / 2, 1]);
    expect(zoneRect(8)).toEqual([1 / 2, 1 / 2, 1, 1]);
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
  const ai = (i: number, xy: [number, number]) =>
    set((s) => Object.assign(s.cubes[i]!, { mode: "ai", link: "up", xy }));

  // 1/9 큐브는 창 모드 큐브다(AI 모드 큐브의 pick은 정리된다): 슬롯 5가 창 w3을 맡고 패드 위에 선다
  const win5 = () =>
    set((s) => {
      Object.assign(s.cubes[5]!, { mode: "window", link: "up", xy: [170, 30] });
      bindPlaced(s, s.cubes[5]!, "w3");
    });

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
    win5();
    set((s) => placed(s, 5));
    for (const [i, xy] of [
      [0, [20, 30]],
      [1, [60, 30]],
      [2, [100, 30]],
      [3, [140, 30]],
      [4, [100, 110]],
    ] as const)
      ai(i, [...xy]);
    expect(r.store.get().layout.map((p) => p.window)).toContain("w3");
    expect(r.store.get().layout).toHaveLength(4);
    expect(rect("w3")).toEqual(NINTH);
  });

  it("1/9 큐브(슬롯 5)가 다섯 큐브가 놓인 뒤에 확정돼도 남는다", () => {
    move(A, null as never);
    move(B, null as never);
    for (const [i, xy] of [
      [0, [20, 30]],
      [1, [60, 30]],
      [2, [100, 30]],
      [3, [140, 30]],
      [4, [100, 110]],
    ] as const)
      ai(i, [...xy]);
    win5();
    set((s) => placed(s, 5));
    expect(rect("w3")).toBeUndefined(); // 이미 배정된 넷이 먼저다
    expect(r.store.get().layout).toHaveLength(4);
  });

  it("넷이 이미 나뉜 뒤 다섯째가 1/9로 확정돼도 기존 배정은 그대로고 전체는 넷이다", () => {
    ai(2, [30, 110]);
    ai(3, [100, 110]); // A · B · C · D가 칸 주인
    expect(r.store.get().layout).toHaveLength(4);
    win5();
    expect(rect("w3")).toBeUndefined(); // 다섯째
    set((s) => placed(s, 5));
    expect(rect("w3")).toBeUndefined();
    expect(rect("ai:A2:F3")).toBeDefined();
    expect(r.store.get().layout).toHaveLength(4);
  });
});

describe("고르기 흐름(이벤트)", () => {
  const bindB = () =>
    set((s) => {
      unbind(s, s.cubes[1]!);
      bindWindow(s, s.cubes[1]!, "w3");
    });
  const grids = () => r.pad.sent("padGrid") as { slot: number; zone: number | null; rest?: boolean }[];
  const lastGrid = () => grids().at(-1);
  const lastItems = () =>
    r.win
      .sent("applyLayout")
      .at(-1)!
      .items.map((i) => i.hwnd);
  const lastRaise = () => (r.win.sent("applyLayout").at(-1) as { raise?: string[] }).raise;
  const TOP_RIGHT: [number, number] = [190, 10];
  const CONFIRM = 3000; // rest를 보낸 뒤 확정까지(padLink PICK_CONFIRM_MS)
  const SETTLED = 100 + CONFIRM; // 자리 잡고 100 ms 뒤 rest를 보내고, 그 CONFIRM 뒤 확정

  it("묶으면 그 창 칸 사각형으로 padBloom을 보낸다", () => {
    bindB();
    expect(r.pad.sent("padBloom")).toEqual([{ slot: 2, rect: [0, 0, 15, 23] }]);
  });

  it("wait에서 4 mm는 grid 없음, 6 mm는 move grid이고 layout은 그대로", () => {
    bindB();
    const before = JSON.stringify(r.store.get().layout);
    move(B, [154, 60]);
    expect(grids()).toEqual([]);
    expect(r.cube(B).pick).toBe("wait");
    move(B, [156, 60]);
    expect(grids()).toEqual([{ slot: 2, zone: 5, rest: false }]);
    expect(r.cube(B).pick).toBe("choosing");
    expect(JSON.stringify(r.store.get().layout)).toBe(before);
  });

  it("오른쪽 위에서 3000 ms 머물면 확정: grid off, 1/9 배치, bloom 한 번 더", async () => {
    bindB();
    move(B, TOP_RIGHT);
    await vi.advanceTimersByTimeAsync(100 + CONFIRM - 1); // rest를 보낸 뒤 2999 ms
    expect(r.cube(B).pick).toBe("choosing");
    await vi.advanceTimersByTimeAsync(1);
    expect(r.cube(B).pick).toBe("placed");
    expect(lastGrid()).toEqual({ slot: 2, zone: null });
    expect(rect("w3")).toEqual(NINTH);
    expect(r.win.sent("applyLayout").at(-1)!.items).toContainEqual({ hwnd: "w3", rect: NINTH });
    expect(r.pad.sent("padBloom")).toHaveLength(2);
    expect(r.pad.sent("padBloom").at(-1)).toEqual({ slot: 2, rect: [0, 12, 7, 23] });
  });

  it("머물기 시작하면 rest grid를 보낸다", () => {
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(500);
    expect(lastGrid()).toEqual({ slot: 2, zone: 2, rest: true });
  });

  it("2999 ms에서 4 mm 넘게 움직이면 확정이 미뤄진다", () => {
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(100 + CONFIRM - 1);
    move(B, [186, 10]);
    expect(lastGrid()?.rest).toBe(false);
    vi.advanceTimersByTime(100 + CONFIRM - 1);
    expect(r.cube(B).pick).toBe("choosing");
    expect(lastGrid()?.rest).toBe(true);
    vi.advanceTimersByTime(1);
    expect(r.cube(B).pick).toBe("placed");
  });

  it("3 mm 안의 떨림은 타이머를 다시 잡지 않는다", () => {
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(CONFIRM);
    move(B, [188, 10]);
    vi.advanceTimersByTime(100);
    expect(r.cube(B).pick).toBe("placed");
  });

  it("칸이 바뀌면 새 칸으로 move grid", () => {
    bindB();
    move(B, [156, 60]);
    move(B, [90, 60]);
    expect(lastGrid()).toEqual({ slot: 2, zone: 4, rest: false });
    expect(r.cube(B).pickZone).toBe(4);
  });

  it("choosing 중 들면 grid off, wait, 창은 그대로, 다시 놓은 자리가 새 기준", () => {
    bindB();
    move(B, TOP_RIGHT);
    r.pad.send("cube", { id: B, xy: TOP_RIGHT, lifted: true });
    expect(lastGrid()).toEqual({ slot: 2, zone: null });
    expect(r.cube(B).pick).toBe("wait");
    expect(rect("w3")).toBeUndefined();
    expect(lastItems()).not.toContain("w3");
    vi.advanceTimersByTime(CONFIRM + 1000);
    expect(r.cube(B).pick).toBe("wait");
    r.pad.send("cube", { id: B, xy: [100, 30], lifted: false });
    expect(r.cube(B).pickFrom).toEqual([100, 30]);
    const n = grids().length;
    move(B, [104, 30]);
    expect(grids()).toHaveLength(n);
    move(B, [106, 30]);
    expect(lastGrid()).toEqual({ slot: 2, zone: 1, rest: false });
  });

  it("choosing 중 패드에서 빼도 같다", () => {
    bindB();
    move(B, TOP_RIGHT);
    move(B, null as never);
    expect(lastGrid()).toEqual({ slot: 2, zone: null });
    expect(r.cube(B).pick).toBe("wait");
    expect(rect("w3")).toBeUndefined();
    expect(lastItems()).not.toContain("w3");
    move(B, [60, 100]);
    expect(r.cube(B).pickFrom).toEqual([60, 100]);
  });

  it("wait는 들었다 놓아도 wait이고 기준 자리만 새로 잡힌다", () => {
    bindB();
    r.pad.send("cube", { id: B, xy: [150, 60], lifted: true });
    r.pad.send("cube", { id: B, xy: [20, 20], lifted: false });
    expect(r.cube(B).pick).toBe("wait");
    expect(r.cube(B).pickFrom).toEqual([20, 20]);
    expect(grids()).toEqual([]);
  });

  it("패드 밖에서 묶인 wait는 처음 놓인 자리가 기준이고 전이는 없다", () => {
    set((s) => bindWindow(s, s.cubes[2]!, "w3"));
    move("A2:F2", [60, 100]);
    expect(r.cube("A2:F2").pick).toBe("wait");
    expect(r.cube("A2:F2").pickFrom).toEqual([60, 100]);
    expect(grids()).toEqual([]);
  });

  it("큐브 둘이 차례로 choosing이면 앞 큐브는 wait로 돌아가고 뒤 큐브만 확정된다", () => {
    bindB();
    set((s) => {
      unbind(s, s.cubes[0]!);
      bindWindow(s, s.cubes[0]!, "w1");
    });
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(500);
    move(A, [60, 110]);
    expect(r.cube(B).pick).toBe("wait");
    expect(r.cube(A).pick).toBe("choosing");
    vi.advanceTimersByTime(100 + CONFIRM - 1);
    expect(r.cube(B).pick).toBe("wait");
    expect(r.cube(A).pick).toBe("choosing");
    vi.advanceTimersByTime(1);
    expect(r.cube(A).pick).toBe("placed");
    expect(r.cube(B).pick).toBe("wait");
    expect(r.cube(A).pickZone).toBe(6);
  });

  it("choosing 중 그 창이 닫히면 pick을 지우고 grid off, 타이머는 아무 일도 안 한다", () => {
    bindB();
    move(B, TOP_RIGHT);
    r.win.send("windowClosed", { hwnd: "w3" });
    expect(r.cube(B).pick).toBeUndefined();
    expect(lastGrid()).toEqual({ slot: 2, zone: null });
    const n = r.win.sent("applyLayout").length;
    vi.advanceTimersByTime(CONFIRM + 1000);
    expect(r.cube(B).pick).toBeUndefined();
    expect(r.win.sent("applyLayout")).toHaveLength(n);
  });

  it("choosing 중 모드를 AI로 바꾸면 grid off", () => {
    bindB();
    move(B, TOP_RIGHT);
    set((s) => void switchMode(s, s.cubes[1]!, "ai"));
    expect(lastGrid()).toEqual({ slot: 2, zone: null });
    vi.advanceTimersByTime(CONFIRM + 1000);
    expect(r.cube(B).pick).toBeUndefined();
  });

  it("hello가 오면 떠 있는 grid를 다시 보낸다", () => {
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(500);
    const n = grids().length;
    r.pad.send("hello", { role: "pad", padId: "p1", fw: "a1b2" });
    expect(grids()).toHaveLength(n + 1);
    expect(lastGrid()).toEqual({ slot: 2, zone: 2, rest: true });
  });

  it("확정 뒤 다른 큐브가 새 창으로 배치에 들어오면 raise의 끝이 1/9 창이다", async () => {
    bindB();
    move(B, TOP_RIGHT);
    await vi.advanceTimersByTimeAsync(SETTLED);
    set((s) => {
      bindPlaced(s, s.cubes[2]!, "w2");
      s.cubes[2]!.xy = [100, 30];
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(lastRaise()?.at(-1)).toBe("w3");
    expect(lastRaise()).toContain("w2");
  });

  it("placed를 6 mm 밀면 pick이 지워지고 다시 나눈다(혼자면 전체 화면)", () => {
    move(A, null as never);
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(SETTLED);
    expect(rect("w3")).toEqual(NINTH);
    move(B, [186, 10]);
    expect(rect("w3")).toEqual(NINTH); // 4 mm: 그대로
    expect(r.cube(B).pick).toBe("placed");
    move(B, [180, 10]);
    expect(r.cube(B).pick).toBeUndefined();
    expect(rect("w3")).toEqual([0, 0, 1, 1]);
  });

  it("placed를 들었다 다시 놓으면 pick이 지워진다", () => {
    move(A, null as never);
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(SETTLED);
    r.pad.send("cube", { id: B, xy: TOP_RIGHT, lifted: true });
    expect(r.cube(B).pick).toBe("placed");
    r.pad.send("cube", { id: B, xy: TOP_RIGHT, lifted: false });
    expect(r.cube(B).pick).toBeUndefined();
    expect(rect("w3")).toEqual([0, 0, 1, 1]);
  });

  it("placed를 뺐다 다시 놓아도 pick이 지워진다", () => {
    move(A, null as never);
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(SETTLED);
    move(B, null as never);
    move(B, TOP_RIGHT);
    expect(r.cube(B).pick).toBeUndefined();
    expect(rect("w3")).toEqual([0, 0, 1, 1]);
  });

  it("placed에서 다른 큐브가 움직여도 1/9 그대로", () => {
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(SETTLED);
    move(A, [40, 100]);
    move(A, [60, 100]);
    expect(rect("w3")).toEqual(NINTH);
    expect(r.cube(B).pick).toBe("placed");
  });

  it("placed 큐브를 패드에서 빼면 1/9 자리를 비우고 다시 나눈다", () => {
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(SETTLED);
    expect(rect("w3")).toEqual(NINTH);
    move(B, null as never);
    expect(rect("w3")).toBeUndefined();
    expect(r.store.get().layout.map((p) => p.window)).toEqual(["w1"]);
    expect(rect("w1")).toEqual([0, 0, 1, 1]);
    expect(r.cube(B).pick).toBe("placed");
    move(B, TOP_RIGHT); // 다시 놓으면 pick이 지워진다
    expect(r.cube(B).pick).toBeUndefined();
  });

  it("맞바꿈으로 창을 넘겨받은 choosing 큐브는 pick · 9칸 · 타이머가 모두 없어진다", () => {
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(500);
    set((s) => bindWindow(s, s.cubes[0]!, "w3")); // A가 B의 w3을 가져가고 B는 w1을 받는다
    expect(r.cube(B).window).toBe("w1");
    expect(r.cube(B).pick).toBeUndefined();
    expect(r.cube(B)).not.toHaveProperty("pickZone");
    expect(lastGrid()).toEqual({ slot: 2, zone: null });
    expect(r.cube(A).pick).toBe("wait");
    vi.advanceTimersByTime(CONFIRM + 1000);
    expect(r.cube(B).pick).toBeUndefined();
    expect(rect("w1")).toBeDefined();
  });

  it("맞바꿈으로 창을 넘겨받은 placed 큐브는 새 창이 1/9로 튀지 않는다", () => {
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(SETTLED);
    set((s) => bindWindow(s, s.cubes[0]!, "w3"));
    expect(r.cube(B).window).toBe("w1");
    expect(r.cube(B).pick).toBeUndefined();
    expect(rect("w1")).not.toEqual(NINTH);
    expect(rect("w1")).toBeDefined();
  });

  it("맞바꿈에서 wait였던 받는 쪽은 bloom을 받지 않고, 묶은 쪽만 받는다", () => {
    bindB();
    expect(r.pad.sent("padBloom")).toHaveLength(1);
    set((s) => bindWindow(s, s.cubes[0]!, "w3"));
    expect(r.cube(B).pick).toBeUndefined();
    const blooms = r.pad.sent("padBloom") as { slot: number }[];
    expect(blooms).toHaveLength(2);
    expect(blooms.at(-1)!.slot).toBe(1);
  });

  it("hasCurrentSplit: 1/9 고정 항목이 지금 큐브와 맞는지도 본다", () => {
    bindB();
    move(B, TOP_RIGHT);
    vi.advanceTimersByTime(SETTLED);
    expect(hasCurrentSplit(r.store.get())).toBe(true);
    // 1/9 큐브의 창이 relayout 없이 사라지면(창 어댑터 재연결 등) 낡은 항목이 남은 배치는 현재가 아니다
    const stale = structuredClone(r.store.get());
    stale.cubes[1]!.window = null;
    expect(stale.layout.some((p) => p.window === "w3")).toBe(true);
    expect(hasCurrentSplit(stale)).toBe(false);
  });

  it("저전압으로 풀린 1/9 창은 다른 큐브가 움직여도 1/9로 되돌려지지 않는다", async () => {
    bindB();
    move(B, TOP_RIGHT);
    await vi.advanceTimersByTimeAsync(SETTLED);
    r.store.change((s) => void release(s, s.cubes[1]!));
    move(A, [40, 100]);
    move(A, [70, 100]);
    await vi.advanceTimersByTimeAsync(0);
    expect(rect("w3")).toBeUndefined();
    expect(lastItems()).not.toContain("w3");
  });

  describe("최소화된 창을 묶으면", () => {
    const mins = (hwnd: string) => r.win.sent("command").filter((c) => c.hwnd === hwnd && c.cmd === "min");

    it("min 명령으로 제자리에서 되살리고(배치 항목 없음), 되살아난 뒤에 bloom을 보낸다", async () => {
      const over: Record<string, { minimized: boolean }> = {};
      r = await rig(over);
      await vi.advanceTimersByTimeAsync(300);
      set((s) => {
        unbind(s, s.cubes[1]!);
        bindWindow(s, s.cubes[1]!, "w4");
      });
      expect(mins("w4")).toHaveLength(1);
      expect(r.pad.sent("padBloom")).toEqual([]);
      await vi.advanceTimersByTimeAsync(300);
      expect(mins("w4")).toHaveLength(1); // 아직 최소화로 읽히는 동안 다시 보내지 않는다
      expect(r.win.sent("applyLayout").some((l) => l.items.some((i) => i.hwnd === "w4"))).toBe(false);
      over.w4 = { minimized: false };
      await vi.advanceTimersByTimeAsync(300);
      expect(r.pad.sent("padBloom")).toEqual([{ slot: 2, rect: [0, 0, 15, 23] }]);
      expect(mins("w4")).toHaveLength(1);
    });

    it("최소화가 아닌 창은 min 명령을 보내지 않는다", async () => {
      bindB();
      await vi.advanceTimersByTimeAsync(300);
      expect(mins("w3")).toHaveLength(0);
    });

    it("wait 큐브를 빼서 창이 내려갔다가 다시 놓이면 min을 한 번 보낸다(bloom은 없다)", async () => {
      const over: Record<string, { minimized: boolean }> = {};
      r = await rig(over);
      bindB();
      await vi.advanceTimersByTimeAsync(300);
      move(B, null as never);
      over.w3 = { minimized: true }; // rules.lift = min: 창 어댑터가 읽는 값
      await vi.advanceTimersByTimeAsync(300);
      const blooms = r.pad.sent("padBloom").length;
      move(B, [60, 100]);
      expect(mins("w3")).toHaveLength(1);
      over.w3 = { minimized: false };
      await vi.advanceTimersByTimeAsync(600);
      expect(mins("w3")).toHaveLength(1);
      expect(r.pad.sent("padBloom")).toHaveLength(blooms);
    });
  });

  it("패드 연결이 끊기면 고르던 큐브는 wait로 돌아가고 확정되지 않는다", async () => {
    bindB();
    move(B, TOP_RIGHT);
    await vi.advanceTimersByTimeAsync(500);
    r.pad.close();
    await vi.advanceTimersByTimeAsync(CONFIRM + 1000);
    expect(r.cube(B).pick).toBe("wait");
    expect(rect("w3")).toBeUndefined();
    expect(r.win.sent("applyLayout").some((l) => l.items.some((i) => i.hwnd === "w3"))).toBe(false);
  });

  it("4개가 이미 배정돼 있으면 다섯째 큐브가 1/9로 확정돼도 기존 배정을 밀어내지 않는다", () => {
    const ai = (i: number, xy: [number, number]) =>
      set((s) => Object.assign(s.cubes[i]!, { mode: "ai", link: "up", xy }));
    ai(2, [30, 110]);
    ai(3, [100, 110]); // A · B · C · D
    expect(r.store.get().layout).toHaveLength(4);
    set((s) => {
      Object.assign(s.cubes[4]!, { mode: "window", link: "up", xy: [170, 30] });
      bindPlaced(s, s.cubes[4]!, "w3");
      placed(s, 4);
    });
    expect(r.store.get().layout).toHaveLength(4);
    expect(rect("w3")).toBeUndefined();
    expect(rect("ai:A2:F3")).toBeDefined();
  });

  it("다른 큐브의 모드 전환은 1/9 큐브가 있어도 밀어 둔 경계선을 지킨다", () => {
    move("A2:F2", [170, 125]); // 패드에 놓아 w3을 묶고
    set((s) => void Object.assign(placed(s, 2), { pickFrom: [170, 125] })); // 1/9에 둔다
    const lines0 = () => r.store.get().split!.lines.map((l) => l.pos);
    const initial = lines0();
    move(A, [90, 60]); // A의 앞면이 선을 밀어 0.5375가 된다
    const lines = () => r.store.get().split!.lines.map((l) => l.pos);
    const before = lines();
    expect(before).not.toEqual(initial); // 선을 밀었다
    const w1 = rect("w1");
    r.store.change((s) => void switchMode(s, s.cubes[1]!, "ai")); // set()은 늘 relayout하므로 쓰지 않는다
    expect(lines()).toEqual(before);
    expect(rect("w1")).toEqual(w1);
    expect(rect("w3")).toEqual(NINTH);
  });

  it("padCells: choosing 큐브의 창 테두리는 그리지 않는다", () => {
    bindB();
    move(B, TOP_RIGHT);
    const geo = [{ hwnd: "w3", rect: [0, 0, 1, 1] as [number, number, number, number], z: 0, minimized: false }];
    expect(padCells(r.store.get(), geo)).toBe(".".repeat(24 * 16));
    vi.advanceTimersByTime(SETTLED);
    expect(padCells(r.store.get(), geo)).toContain("2");
  });
});
