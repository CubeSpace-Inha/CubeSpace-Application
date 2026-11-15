import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { A, B, C_OFF_PAD, rig } from "./rig";

let r: Awaited<ReturnType<typeof rig>>;
let store: typeof r.store, api: typeof r.api, pad: typeof r.pad, win: typeof r.win, cube: typeof r.cube;

// rules.backSec은 기본값 2
beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
  ({ store, api, pad, win, cube } = r);
});
afterEach(() => vi.useRealTimers());

const w1 = () => store.get().windows.find((w) => w.id === "w1")!;

it("들어도 2초 안에 다시 놓으면 배치를 다시 보내지 않는다", () => {
  const n = win.sent("applyLayout").length;
  pad.send("cube", { id: A, xy: null });
  expect(cube(A).state).toBe("lifted");
  expect(cube(A).xy).not.toBeNull();
  vi.advanceTimersByTime(1999);
  pad.send("cube", { id: A, xy: [40, 60] });
  vi.advanceTimersByTime(5000);
  expect(cube(A).state).toBe("run");
  expect(win.sent("applyLayout")).toHaveLength(n);
  expect(win.sent("command")).toEqual([]);
});

it("2초가 지나면 그 창을 최소화하고 배치에서 뺀다. 묶임은 남는다", () => {
  pad.send("cube", { id: A, xy: null });
  vi.advanceTimersByTime(2000);
  expect(cube(A).xy).toBeNull();
  expect(cube(A).window).toBe("w1");
  expect(win.sent("command")).toEqual([expect.objectContaining({ hwnd: "w1", cmd: "minOnly" })]);
  expect(store.get().layout.some((p) => p.window === "w1")).toBe(false);
});

it("내릴 때 닫기로 정해 두었으면 2초 뒤 그 창을 닫게 한다", async () => {
  await api.setRules({ lift: "close" });
  pad.send("cube", { id: A, xy: null });
  vi.advanceTimersByTime(2000);
  expect(win.sent("command")).toEqual([expect.objectContaining({ hwnd: "w1", cmd: "close" })]);
});

it("유예 중에 다른 큐브가 움직이거나 배터리 값이 와도 든 큐브의 자리는 남는다", () => {
  pad.send("cube", { id: A, xy: null });
  pad.send("cube", { id: B, xy: [150, 60] });
  pad.send("diag", { id: A, rssi: null, battPct: 50 });
  expect(cube(A).xy).not.toBeNull();
  expect(cube(A).state).toBe("lifted");
});

it("유예 중에는 든 큐브의 자리가 빈 스냅샷이 한 번도 나가지 않는다(sync가 와도)", () => {
  const seen: (readonly number[] | null)[] = [];
  store.subscribe((s) => void seen.push(s.cubes.find((c) => c.mac4 === A)!.xy));
  pad.send("cube", { id: A, xy: null });
  pad.send("cube", { id: B, xy: [150, 70] });
  pad.send("diag", { id: B, rssi: null, battPct: 40 });
  pad.send("sync", {
    cubes: [
      { id: A, xy: null, link: "up", battPct: 80 },
      { id: B, xy: [150, 70], link: "up", battPct: 40 },
      { id: C_OFF_PAD, xy: null, link: "up", battPct: 80 },
    ],
  });
  vi.advanceTimersByTime(1999);
  expect(seen.length).toBeGreaterThan(3);
  expect(seen.every((xy) => xy !== null)).toBe(true);
  vi.advanceTimersByTime(1);
  expect(seen.at(-1)).toBeNull();
});

it("유예 중에 null이 또 와도 유예가 늘어나지 않고, 다시 놓으면 돌리기가 된다", () => {
  pad.send("cube", { id: A, xy: null });
  vi.advanceTimersByTime(1500);
  pad.send("cube", { id: A, xy: null });
  vi.advanceTimersByTime(500);
  expect(cube(A).xy).toBeNull();
  pad.send("cube", { id: A, xy: [40, 60] });
  expect(cube(A).state).toBe("run");
  pad.send("turn", { id: A, dir: "cw" });
  expect(store.get().picker).not.toBeNull();
});

it("이미 최소화된 창이면 최소화 명령을 보내지 않는다", () => {
  store.change((s) => (s.windows.find((w) => w.id === "w1")!.status = "minimized"));
  pad.send("cube", { id: A, xy: null });
  vi.advanceTimersByTime(2000);
  expect(cube(A).xy).toBeNull();
  expect(win.sent("command")).toEqual([]);
});

it("다시 놓으면 같은 창이 배치에 돌아온다. 응답 없음도 풀린다", () => {
  pad.send("cube", { id: A, xy: null });
  vi.advanceTimersByTime(2000);
  pad.send("cube", { id: A, xy: [40, 60] });
  expect(w1().status).toBe("linked");
  expect(store.get().layout.some((p) => p.window === "w1")).toBe(true);

  // 패드 밖에 있는 동안 응답 없음이 된 창도 다시 놓으면 linked로 돌아와 배치를 다시 시도한다
  pad.send("cube", { id: A, xy: null });
  vi.advanceTimersByTime(2000);
  store.change((s) => (s.windows.find((w) => w.id === "w1")!.status = "noResponse"));
  pad.send("cube", { id: A, xy: [40, 60] });
  expect(w1().status).toBe("linked");
  expect(store.get().layout.some((p) => p.window === "w1")).toBe(true);
});

it("들었다 놓기를 빠르게 되풀이해도 타이머가 겹치지 않는다", () => {
  for (let i = 0; i < 3; i++) {
    pad.send("cube", { id: A, xy: null });
    vi.advanceTimersByTime(500);
    pad.send("cube", { id: A, xy: [40, 60] });
  }
  vi.advanceTimersByTime(5000);
  expect(cube(A).xy).toEqual([40, 60]);
  expect(win.sent("command")).toEqual([]);
});

it("유예 중인 큐브의 돌리기는 무시한다", () => {
  pad.send("cube", { id: A, xy: null });
  pad.send("turn", { id: A, dir: "cw" });
  expect(store.get().picker).toBeNull();
});

it("유예 중에 패드가 끊겨도 뒤늦은 타이머가 최소화 명령을 보내지 않는다", () => {
  pad.send("cube", { id: A, xy: null });
  pad.close();
  vi.advanceTimersByTime(5000);
  expect(win.sent("command")).toEqual([]);
});
