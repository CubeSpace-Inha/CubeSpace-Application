import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindWindow } from "../src/bind";
import { fakeConn } from "./fakeConn";
import { A, B, C_OFF_PAD, rig, setup } from "./rig";

// 패드 위 AI 모드 큐브도 화면 칸 하나를 차지한다. 열쇠는 ai:<mac4>이고 창 어댑터로는 가지 않는다

type R = Awaited<ReturnType<typeof rig>>;
let r: R;

const E = "A2:F4"; // 견본 큐브 E(슬롯 4): rig에서는 패드 밖

beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
});
afterEach(() => vi.useRealTimers());

const keys = () => r.store.get().layout.map((p) => p.window);
const rects = () => r.store.get().layout.map((p) => p.rect);
const rectOf = (key: string) => r.store.get().layout.find((p) => p.window === key)!.rect;
const layouts = () => r.win.sent("applyLayout");
const cmds = () => r.win.sent("command").map((c) => [c.hwnd, c.cmd]);
const win = (id: string) => r.store.get().windows.find((w) => w.id === id)!;

describe("모드를 바꿔도 칸을 지키는 큐브는 열쇠만 바뀐다", () => {
  it.each([
    ["화면 API(setMode)", () => r.api.setMode(1, "ai")],
    ["패드의 두 번 두드림", () => r.pad.send("tap", { id: B })],
  ])("%s로 B를 AI 모드로 바꾸면 B의 칸이 ai:A2:F1로 남고, 창 어댑터에는 w1만 간다", async (_, toAi) => {
    const before = rectOf("w2");
    await toAi();
    expect(r.cube(B).mode).toBe("ai");
    expect(keys()).toEqual(["w1", "ai:A2:F1"]);
    expect(rectOf("ai:A2:F1")).toEqual(before);
    expect(layouts().at(-1)!.items).toEqual([{ hwnd: "w1", rect: [0, 0, 0.475, 1] }]);
  });

  it("선을 민 뒤에 모드를 바꿔도 선 자리가 그대로다(칸 · 칸 주인 · 선의 앞뒤 열쇠만 바뀐다). AI → 창도 같다", async () => {
    r.pad.send("cube", { id: A, xy: [90, 60] }); // 앞면 107.5 mm: 선 0.475 → 0.5375
    const pushed = rects();
    expect(pushed).toEqual([
      [0, 0, 0.5375, 1],
      [0.5375, 0, 1, 1],
    ]);
    await r.api.setMode(1, "ai");
    expect(keys()).toEqual(["w1", "ai:A2:F1"]);
    expect(rects()).toEqual(pushed);
    expect(r.store.get().split).toEqual({
      lines: [{ axis: "x", pos: 0.5375, span: [0, 1], before: ["w1"], after: ["ai:A2:F1"] }],
      owner: { w1: A, "ai:A2:F1": B },
    });
    await r.api.setMode(1, "window");
    expect(win("w2").status).toBe("linked");
    expect(keys()).toEqual(["w1", "w2"]);
    expect(rects()).toEqual(pushed);
    expect(r.store.get().split).toEqual({
      lines: [{ axis: "x", pos: 0.5375, span: [0, 1], before: ["w1"], after: ["w2"] }],
      owner: { w1: A, w2: B },
    });
    // 맡은 창이 칸으로 돌아오게 어댑터에 다시 보낸다
    expect(layouts().at(-1)!.items).toEqual([
      { hwnd: "w1", rect: [0, 0, 0.5375, 1] },
      { hwnd: "w2", rect: [0.5375, 0, 1, 1] },
    ]);
  });

  it("맡은 창이 없는 큐브가 창 모드로 돌아오면 칸을 내놓고 다시 나눈다", async () => {
    await r.api.setMode(1, "ai");
    r.win.send("windowClosed", { hwnd: "w2" });
    expect(r.cube(B).window).toBeNull();
    expect(keys()).toEqual(["w1", "ai:A2:F1"]); // AI 칸은 맡은 창과 상관없다
    await r.api.setMode(1, "window");
    expect(r.store.get().layout).toEqual([{ window: "w1", rect: [0, 0, 1, 1] }]);
    expect(r.store.get().split).toEqual({ lines: [], owner: { w1: A } });
  });

  it("다섯째 큐브가 기다리는 중에 칸을 가진 큐브가 모드를 바꿔도 그 큐브가 칸을 지킨다", async () => {
    r.store.change((s) => {
      for (const id of ["w3", "w4", "w5"]) s.windows.find((w) => w.id === id)!.status = "linked";
      bindWindow(s, s.cubes[2]!, "w3"); // C: 패드 밖
      bindWindow(s, s.cubes[3]!, "w4"); // D: 패드 위(무선 끊김이지만 빛이 보인다)
      bindWindow(s, s.cubes[4]!, "w5"); // E: 패드 밖
    });
    r.pad.send("cube", { id: E, xy: [20, 120] });
    expect(keys()).toEqual(["w1", "w2", "w4", "w5"]);
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 30] }); // 다섯째: 슬롯은 E보다 앞이지만 기다린다
    expect(r.store.get().notice).toMatchObject({ slot: 2, kind: "full4" });
    const before = rects();
    await r.api.setMode(4, "ai");
    expect(keys()).toEqual(["w1", "w2", "w4", "ai:A2:F4"]);
    expect(rects()).toEqual(before);
    await r.api.setMode(4, "window");
    expect(keys()).toEqual(["w1", "w2", "w4", "w5"]);
    expect(rects()).toEqual(before);
  });
});

describe("AI 모드 큐브의 칸", () => {
  it("맡은 창이 없는 AI 모드 큐브도 패드 위면 칸을 차지하고, 패드 밖이면 차지하지 않는다", async () => {
    await r.api.setMode(2, "ai"); // C: 패드 밖, 맡은 창 없음
    expect(keys()).toEqual(["w1", "w2"]);
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 120] });
    expect(r.cube(C_OFF_PAD).window).toBeNull(); // AI 모드 큐브는 놓아도 밑의 창에 묶지 않는다
    expect(keys()).toEqual(["w1", "w2", "ai:A2:F2"]);
    expect(
      layouts()
        .at(-1)!
        .items.map((i) => i.hwnd),
    ).toEqual(["w1", "w2"]);
    r.pad.send("cube", { id: C_OFF_PAD, xy: null });
    expect(keys()).toEqual(["w1", "w2"]);
    expect(cmds()).toEqual([]);
  });

  it("AI 칸 안에 놓은 안 묶인 창 모드 큐브는 패드가 가린 그 밑의 창에 묶지 않고, 칸 밖에 놓으면 지금처럼 묶는다", async () => {
    await r.api.setMode(1, "ai");
    // 창은 모두 화면 전체라 안 묶인 메모장(w3)이 B의 칸도 덮는다
    expect(rectOf("ai:A2:F1")).toEqual([0.475, 0, 1, 1]);
    r.pad.send("cube", { id: C_OFF_PAD, xy: [170, 60] }); // (0.85, 0.45): B의 칸 안
    expect(r.cube(C_OFF_PAD)).toMatchObject({ mode: "window", window: null });
    r.pad.send("cube", { id: C_OFF_PAD, xy: null });
    r.pad.send("cube", { id: C_OFF_PAD, xy: [20, 60] }); // (0.1, 0.45): 칸 밖(A의 칸)
    expect(r.cube(C_OFF_PAD).window).toBe("w3");
  });

  it("패드 위 큐브가 다섯(창 + AI)이면 넷만 칸을 갖고 다섯째에 full4 알림과 깜빡임", async () => {
    r.store.change((s) => {
      s.windows.find((w) => w.id === "w4")!.status = "linked";
      bindWindow(s, s.cubes[3]!, "w4"); // D: 패드 위(무선 끊김이지만 빛이 보인다)
    });
    await r.api.setMode(2, "ai");
    await r.api.setMode(4, "ai");
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 30] });
    expect(keys()).toEqual(["w1", "w2", "ai:A2:F2", "w4"]);
    const before = r.store.get().layout;
    r.pad.send("cube", { id: E, xy: [20, 120] });
    expect(r.store.get().layout).toEqual(before);
    expect(r.store.get().notice).toMatchObject({ slot: 4, kind: "full4" });
    expect(r.pad.sent("find")).toEqual([{ cubeId: E }]);
  });

  it("무선이 끊긴 채 빛이 사라지면 AI 칸이 배치에서 빠지고 창 명령은 나가지 않는다", async () => {
    await r.api.setMode(1, "ai");
    const n = cmds().length; // AI로 갈 때 내린 w2
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "up", battPct: 80 },
        { id: B, xy: [150, 60], link: "down", battPct: null },
      ],
    });
    expect(keys()).toEqual(["w1", "ai:A2:F1"]); // 빛이 보이는 동안은 남는다
    r.pad.send("cube", { id: B, xy: null });
    expect(r.cube(B).xy).toBeNull();
    expect(r.store.get().layout).toEqual([{ window: "w1", rect: [0, 0, 1, 1] }]);
    expect(layouts().at(-1)!.items).toEqual([{ hwnd: "w1", rect: [0, 0, 1, 1] }]);
    expect(cmds()).toHaveLength(n);
  });

  // 패드가 끊겼다 다시 붙고 A만 다시 식별된다
  function replug() {
    r.pad.close();
    const p2 = fakeConn();
    r.link.attach(p2.conn);
    p2.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
    return p2;
  }

  it("재인식 대기가 끝나 자리가 지워지면 AI 칸이 배치에서 빠지고 창 명령은 나가지 않는다", async () => {
    await r.api.setMode(1, "ai");
    const n = cmds().length;
    const p2 = replug();
    p2.emit("sync", { cubes: [] });
    p2.emit("cube", { id: A, xy: [40, 60] });
    vi.advanceTimersByTime(14_999);
    expect(keys()).toEqual(["w1", "ai:A2:F1"]);
    vi.advanceTimersByTime(1);
    expect(r.cube(B)).toMatchObject({ state: "recog", xy: null });
    expect(r.store.get().layout).toEqual([{ window: "w1", rect: [0, 0, 1, 1] }]);
    expect(cmds()).toHaveLength(n);
  });

  it("기다린 시간이 지난 뒤 무선이 끊겨 자리가 지워져도 AI 칸이 빠진다", async () => {
    await r.api.setMode(1, "ai");
    const n = cmds().length;
    const p2 = replug();
    p2.emit("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "up", battPct: 80 },
        { id: B, xy: null, link: "up", battPct: 80 },
      ],
    });
    vi.advanceTimersByTime(20_000);
    expect(keys()).toEqual(["w1", "ai:A2:F1"]); // 무선이 붙어 있으면 아직 식별 중일 수 있어 기다린다
    p2.emit("sync", { cubes: [{ id: A, xy: [40, 60], link: "up", battPct: 80 }] });
    expect(r.cube(B)).toMatchObject({ state: "recog", xy: null, link: "down" });
    expect(r.store.get().layout).toEqual([{ window: "w1", rect: [0, 0, 1, 1] }]);
    expect(cmds()).toHaveLength(n);
  });
});

describe("monitor.work", () => {
  it("rig: 창 어댑터가 준 주 모니터의 작업 영역이 실린다", () => {
    expect(r.store.get().monitor).toEqual({ no: 1, count: 1, work: [0, 0, 1920, 1040] });
  });

  it("고른 모니터의 작업 영역이 실리고, 화면 API나 패드 옆 버튼으로 모니터를 바꾸면 따라 바뀐다", async () => {
    const { store, api, win, pad } = setup();
    expect(store.get().monitor.work).toBeNull(); // 창 어댑터가 붙기 전에는 모른다
    const w = fakeConn((type) =>
      type === "listMonitors"
        ? [
            { no: 1, primary: true, work: [0, 0, 1920, 1040] },
            { no: 2, primary: false, work: [1920, -200, 2560, 1400] },
          ]
        : [],
    );
    await win.attach(w.conn);
    expect(store.get().monitor).toEqual({ no: 1, count: 2, work: [0, 0, 1920, 1040] });
    await api.setMonitor(2);
    expect(store.get().monitor).toEqual({ no: 2, count: 2, work: [1920, -200, 2560, 1400] });
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("padButton", {});
    await vi.advanceTimersByTimeAsync(400); // 더블클릭을 기다린 뒤 모니터가 바뀐다
    expect(store.get().monitor).toEqual({ no: 1, count: 2, work: [0, 0, 1920, 1040] });
  });
});
