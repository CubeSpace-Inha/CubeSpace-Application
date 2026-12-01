import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { unbind } from "../src/bind";
import { A, B, C_OFF_PAD, rig } from "./rig";

let r: Awaited<ReturnType<typeof rig>>;
let store: typeof r.store, api: typeof r.api, pad: typeof r.pad, win: typeof r.win, cube: typeof r.cube;

// 큐브 A는 패드 위 [40, 60]에서 창 w1을 맡는다(state "run"). 빼면 기다리지 않고 바로 내린다
beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
  ({ store, api, pad, win, cube } = r);
});
afterEach(() => vi.useRealTimers());

const w1 = () => store.get().windows.find((w) => w.id === "w1")!;
const cmds = () => win.sent("command").map((c) => [c.hwnd, c.cmd]);
const placed = () => store.get().layout.some((p) => p.window === "w1");
const LIFT = { id: A, xy: [42, 61], lifted: true };

it("패드에서 사라지면 기다리지 않고 바로 내린다", () => {
  pad.send("cube", { id: A, xy: null });
  expect(cube(A)).toMatchObject({ xy: null, state: "run" });
  expect(w1().status).toBe("minimized");
  expect(cmds()).toEqual([["w1", "minOnly"]]);
  expect(cube(A).window).toBe("w1"); // 묶임은 남는다
  expect(placed()).toBe(false);
});

it("내렸을 때 규칙이 닫기면 닫는다", async () => {
  await api.setRules({ lift: "close" });
  pad.send("cube", { id: A, xy: null });
  expect(cmds()).toEqual([["w1", "close"]]);
});

it("살짝 뜨면 자리와 배치가 그대로이고 창 명령이 없다", () => {
  const before = store.get().layout;
  const n = win.sent("applyLayout").length;
  pad.send("cube", LIFT);
  expect(cube(A)).toMatchObject({ state: "lifted", xy: [40, 60] });
  expect(store.get().layout).toEqual(before);
  expect(win.sent("applyLayout")).toHaveLength(n);
  expect(cmds()).toEqual([]);
});

it("살짝 뜬 동안 배터리 값이나 다른 큐브의 움직임이 와도 들림과 자리가 남는다", () => {
  pad.send("cube", LIFT);
  pad.send("diag", { id: A, rssi: null, battPct: 50 });
  pad.send("cube", { id: B, xy: [150, 70] });
  expect(cube(A)).toMatchObject({ state: "lifted", xy: [40, 60], battPct: 50 });
});

it("다시 닿으면 앞 상태로 돌아간다", () => {
  pad.send("cube", LIFT);
  pad.send("cube", LIFT); // 살짝 뜸이 또 와도 앞 상태는 처음 것
  expect(cube(A).state).toBe("lifted");
  pad.send("cube", { id: A, xy: [41, 60] });
  expect(cube(A)).toMatchObject({ state: "run", xy: [41, 60] });
  expect(cmds()).toEqual([]);
});

it("살짝 뜬 동안 다이얼을 돌려도 고르지 않고, 다시 닿으면 앞 상태 그대로다(12/01: 들면 고르기 취소)", () => {
  pad.send("cube", LIFT);
  pad.send("dial", { id: A, level: -1 });
  vi.advanceTimersByTime(1000);
  pad.send("dial", { id: A, level: 0 });
  vi.advanceTimersByTime(1000);
  expect(store.get().picker).toBeNull();
  pad.send("cube", { id: A, xy: [40, 60] });
  expect(cube(A)).toMatchObject({ window: "w1", state: "run" });
});

it("안 묶인 큐브가 살짝 떴다 닿으면 idle 그대로다", () => {
  store.change(
    (s) =>
      void unbind(
        s,
        s.cubes.find((c) => c.mac4 === A)!,
      ),
  );
  pad.send("cube", LIFT);
  pad.send("dial", { id: A, level: 1 });
  expect(cube(A)).toMatchObject({ window: null, state: "lifted" });
  pad.send("cube", { id: A, xy: [40, 60] });
  expect(cube(A)).toMatchObject({ window: null, state: "idle" });
});

it("살짝 뜬 뒤 사라지면 내린다", () => {
  pad.send("cube", LIFT);
  pad.send("cube", { id: A, xy: null });
  expect(cube(A)).toMatchObject({ state: "run", xy: null });
  expect(w1().status).toBe("minimized");
  expect(cmds()).toEqual([["w1", "minOnly"]]);
});

it("패드 밖이던 큐브가 살짝 뜸을 알려도 패드 밖에 남는다", () => {
  pad.send("cube", { id: C_OFF_PAD, xy: [100, 50], lifted: true });
  expect(cube(C_OFF_PAD)).toMatchObject({ xy: null, state: "idle" });
});

it("살짝 뜬 채 패드가 끊기면 자리는 두고 들림을 풀어 재인식 대기로 둔다", () => {
  pad.send("cube", LIFT);
  pad.close();
  expect(cube(A)).toMatchObject({ state: "recog", xy: [40, 60] });
  expect(cmds()).toEqual([]);
});

it("이미 최소화된 창에는 최소화를 다시 보내지 않는다", () => {
  store.change((s) => (s.windows.find((w) => w.id === "w1")!.status = "minimized"));
  pad.send("cube", { id: A, xy: null });
  expect(cube(A).xy).toBeNull();
  expect(cmds()).toEqual([]);
});

it("다시 놓으면 같은 창이 배치에 돌아온다. 응답 없음도 풀린다", () => {
  pad.send("cube", { id: A, xy: null });
  pad.send("cube", { id: A, xy: [40, 60] });
  expect(w1().status).toBe("linked");
  expect(placed()).toBe(true);

  // 패드 밖에 있는 동안 응답 없음이 된 창도 다시 놓으면 linked로 돌아와 배치를 다시 시도한다
  pad.send("cube", { id: A, xy: null });
  store.change((s) => (s.windows.find((w) => w.id === "w1")!.status = "noResponse"));
  pad.send("cube", { id: A, xy: [40, 60] });
  expect(w1().status).toBe("linked");
  expect(placed()).toBe(true);
});

it("도크와 충전을 큐브에 옮긴다", () => {
  pad.send("diag", { id: A, rssi: null, battPct: 92, docked: true, charging: true });
  expect(cube(A)).toMatchObject({ docked: true, charging: true, battPct: 92 });
  pad.send("sync", { cubes: [{ id: B, xy: [150, 60], link: "up", battPct: 80, docked: true, charging: false }] });
  expect(cube(B)).toMatchObject({ docked: true, charging: false });
});

it("diag에 도크 · 충전이 없으면 거짓이다", () => {
  pad.send("diag", { id: A, rssi: null, battPct: 92, docked: true, charging: true });
  expect(cube(A).docked).toBe(true);
  pad.send("diag", { id: A, rssi: null, battPct: 91 });
  expect(cube(A)).toMatchObject({ docked: false, charging: false, battPct: 91 });
});

it("무선이 끊겨도 도크와 충전의 마지막 값이 남는다", () => {
  pad.send("diag", { id: A, rssi: null, battPct: 92, docked: true, charging: true });
  pad.send("sync", { cubes: [{ id: B, xy: [150, 60], link: "up", battPct: 80 }] }); // A가 빠졌다
  expect(cube(A)).toMatchObject({ link: "down", docked: true, charging: true });
});
