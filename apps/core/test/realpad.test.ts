import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ItemResult, WinInfo } from "@cubespace/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachPersist } from "../src/persist";
import { seedDev } from "../src/seed";
import { fakeConn } from "./fakeConn";
import { bindPlaced, A, B, C_OFF_PAD, D_DOWN, rig, setup } from "./rig";
import { PICK_3X3 } from "../src/bind";

// 실물 패드(pad-usb)가 보내는 두드림 · 놓기 · 배터리 · 시작 때 sync를 core가 어떻게 받는지

type R = Awaited<ReturnType<typeof rig>>;
let r: R;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const win = (id: string) => r.store.get().windows.find((w) => w.id === id)!;
const cmds = () => r.win.sent("command").map((c) => [c.hwnd, c.cmd]);
const layouts = () => r.win.sent("applyLayout");
const placed = () => r.store.get().layout.map((p) => [p.window, p.rect]);
// 패드 왼쪽 위 구석(화면 [0, 0.2] 안)과 오른쪽 아래 구석
const TOP_LEFT = [20, 20] as [number, number];
const BOTTOM_RIGHT = [190, 125] as [number, number];

describe("두 번 두드림", () => {
  beforeEach(async () => (r = await rig()));

  it("창 모드 ↔ AI 모드를 setMode처럼 바꾼다", () => {
    r.pad.send("tap", { id: A });
    expect(r.cube(A).mode).toBe("ai");
    expect(win("w1").status).toBe("minimized");
    expect(cmds()).toEqual([["w1", "minOnly"]]);
    // A의 칸은 AI 칸(ai:A2:F0)으로 남고, 창 어댑터에는 w2만 간다
    expect(placed().map(([w]) => w)).toEqual(["ai:A2:F0", "w2"]);
    expect(
      layouts()
        .at(-1)!
        .items.map((i) => i.hwnd),
    ).toEqual(["w2"]);
    r.pad.send("tap", { id: A });
    expect(r.cube(A).mode).toBe("window");
    expect(win("w1").status).toBe("linked");
    expect(placed().map(([w]) => w)).toEqual(["w1", "w2"]);
  });

  it("끊김 · 패드 밖 · 고르는 중이면 그대로", () => {
    r.pad.send("tap", { id: D_DOWN });
    r.pad.send("tap", { id: C_OFF_PAD });
    r.pad.send("dial", { id: A, level: 1 });
    expect(r.store.get().picker?.slot).toBe(0);
    r.pad.send("tap", { id: A });
    expect([r.cube(D_DOWN), r.cube(C_OFF_PAD), r.cube(A)].map((c) => c.mode)).toEqual(["window", "window", "window"]);
    expect(cmds()).toEqual([]);
  });
});

describe("놓아 묶기", () => {
  it.skipIf(!PICK_3X3)(
    "안 묶인 창 모드 큐브를 보이는 안 묶인 창 위에 놓으면 그 창에 묶이고, 3 × 3 고르기를 기다리는 동안은 배치에 들지 않는다",
    async () => {
      r = await rig();
      r.pad.send("cube", { id: A, xy: null });
      r.pad.send("cube", { id: B, xy: null });
      r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] });
      expect(r.cube(C_OFF_PAD)).toMatchObject({ window: "w3", state: "run" });
      expect(win("w3")).toMatchObject({ owner: "C", status: "linked" });
      expect(r.cube(C_OFF_PAD).pick).toBe("wait");
      expect(placed()).toEqual([]); // 창은 지금 자리 그대로(전체 화면으로 가지 않는다)
      await vi.advanceTimersByTimeAsync(0); // 배치 요청은 한 번에 하나라 마지막 배치는 앞 답 뒤에 나간다
      expect(
        layouts()
          .at(-1)!
          .items.map((i) => i.hwnd),
      ).not.toContain("w3");
    },
  );

  it("겹친 창이면 가장 앞(z가 작은) 창에 묶는다. 최소화 · 관리자 권한 · 응답 없음 창은 고르지 않는다", async () => {
    r = await rig({ w3: { z: 2 }, w4: { minimized: false, z: 1 }, w5: { z: 0 }, w6: { z: 0 } });
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD).window).toBe("w4");
  });

  it("묶지 않을 앱 · 항상 위 창은 고르지 않는다", async () => {
    r = await rig({ w3: { top: true } });
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD).window).toBeNull();
  });

  it("묶인 큐브를 다른 안 묶인 창 위에 놓아도 맡은 창 그대로", async () => {
    r = await rig({ w1: { rect: [0.5, 0.5, 1, 1] }, w2: { rect: [0.5, 0.5, 1, 1] }, w3: { rect: [0, 0, 0.5, 0.5] } });
    r.pad.send("cube", { id: A, xy: null });
    r.pad.send("cube", { id: A, xy: TOP_LEFT });
    expect(r.cube(A).window).toBe("w1");
    expect(win("w3").owner).toBeNull();
  });

  it("안 묶인 큐브를 묶인 창 위나 빈 곳에 놓으면 묶이지 않는다", async () => {
    r = await rig({ w1: { rect: [0, 0, 0.5, 0.5] }, w2: { rect: [0, 0, 0.5, 0.5] }, w3: { rect: [0.9, 0, 1, 0.1] } });
    r.pad.send("cube", { id: C_OFF_PAD, xy: TOP_LEFT }); // 묶인 w1 · w2 위
    expect(r.cube(C_OFF_PAD).window).toBeNull();
    r.pad.send("cube", { id: C_OFF_PAD, xy: null });
    r.pad.send("cube", { id: C_OFF_PAD, xy: BOTTOM_RIGHT }); // 아무 창도 없음
    expect(r.cube(C_OFF_PAD).window).toBeNull();
  });

  it("미는 동안(xy만 바뀜)에는 묶지 않고 놓이는 순간에만 묶는다", async () => {
    r = await rig({ w3: { rect: [0, 0, 0.5, 0.5] } });
    r.pad.send("cube", { id: C_OFF_PAD, xy: BOTTOM_RIGHT });
    r.pad.send("cube", { id: C_OFF_PAD, xy: TOP_LEFT });
    expect(r.cube(C_OFF_PAD).window).toBeNull();
  });

  it("지금 최소화된 창 위에 놓으면 묶지 않는다", async () => {
    r = await rig({ w3: { rect: [0.9, 0.9, 1, 1] }, w4: { rect: [0, 0, 1, 1] } }); // w4는 최소화
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD).window).toBeNull();
  });

  it("붙을 때 최소화였다가 사용자가 다시 띄운 창에도 묶는다(250 ms 자리 읽기 기준)", async () => {
    const over = { w3: { rect: [0.9, 0.9, 1, 1] as [number, number, number, number] }, w4: { minimized: true } };
    r = await rig(over);
    expect(win("w4").status).toBe("minimized");
    over.w4.minimized = false;
    await vi.advanceTimersByTimeAsync(300);
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD).window).toBe("w4");
    expect(win("w4")).toMatchObject({ owner: "C", status: "linked" });
  });
});

describe("배터리 · 무선 · 잠듦", () => {
  beforeEach(async () => (r = await rig()));

  it("pad-usb를 다시 켜 배터리를 모르는(null) sync · diag가 와도 마지막 배터리를 지킨다(#32)", () => {
    r.pad.send("diag", { id: A, rssi: null, battPct: 64 });
    expect(r.cube(A).battPct).toBe(64);
    const level = r.cube(A).battLevel;
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "up", battPct: null },
        { id: B, xy: [150, 60], link: "up", battPct: null },
      ],
    });
    r.pad.send("diag", { id: A, rssi: null, battPct: null });
    expect(r.cube(A)).toMatchObject({ battPct: 64, battLevel: level });
    // 큐브가 새 값을 보내면 그 값으로 바뀐다
    r.pad.send("diag", { id: A, rssi: null, battPct: 63 });
    expect(r.cube(A).battPct).toBe(63);
  });

  it("저전압이면 묶임만 풀고 창은 그대로, 다음 배치 계기까지 배치도 그대로", async () => {
    const n = layouts().length;
    const before = placed();
    r.pad.send("diag", { id: A, rssi: null, battPct: 2, lowVolt: true });
    expect(r.cube(A)).toMatchObject({ link: "down", downReason: "lowVolt", window: null, state: "idle" });
    expect(win("w1")).toMatchObject({ owner: null, status: "linked" });
    expect(cmds()).toEqual([]);
    expect(layouts()).toHaveLength(n);
    // 다른 큐브의 배터리 · sync · 창 목록 갱신만으로는 남은 창이 커지지 않는다
    r.pad.send("diag", { id: B, rssi: null, battPct: 70 });
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "down", battPct: 2, lowVolt: true },
        { id: B, xy: [150, 60], link: "up", battPct: 70 },
        { id: C_OFF_PAD, xy: null, link: "up", battPct: 80 },
      ],
    });
    r.win.send("windowOpened", { hwnd: "w7", exe: "notepad.exe", title: "새 창", minimized: false } as WinInfo);
    await vi.advanceTimersByTimeAsync(600);
    expect(layouts()).toHaveLength(n);
    expect(placed()).toEqual(before);
    expect(cmds()).toEqual([]);
    // 다른 큐브를 옮기면 남은 묶인 창이 화면을 채운다
    r.pad.send("cube", { id: B, xy: [150, 70] });
    expect(layouts()).toHaveLength(n + 1);
    expect(layouts().at(-1)!.items).toEqual([{ hwnd: "w2", rect: [0, 0, 1, 1] }]);
  });

  it("저전압 큐브를 아직 연결로 적은 sync 뒤 빛이 사라져도 끊김으로 보고 배치를 다시 하지 않는다", () => {
    const n = layouts().length;
    const before = placed();
    r.pad.send("diag", { id: A, rssi: null, battPct: 2, lowVolt: true });
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "up", battPct: 2, lowVolt: true },
        { id: B, xy: [150, 60], link: "up", battPct: 80 },
      ],
    });
    expect(r.cube(A)).toMatchObject({ link: "down", downReason: "lowVolt" });
    r.pad.send("cube", { id: A, xy: null });
    expect(r.cube(A)).toMatchObject({ link: "down", downReason: "lowVolt" });
    expect(layouts()).toHaveLength(n);
    expect(placed()).toEqual(before);
    expect(cmds()).toEqual([]);
  });

  it("잠듦을 연결로 적은 sync가 와도 끊김(sleep)으로 본다", () => {
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "up", battPct: 60, asleep: true },
        { id: B, xy: [150, 60], link: "up", battPct: 80 },
      ],
    });
    expect(r.cube(A)).toMatchObject({ link: "down", downReason: "sleep", window: "w1" });
  });

  it("저전압 큐브의 빛이 사라져도 배치를 다시 하지 않는다", () => {
    const n = layouts().length;
    r.pad.send("diag", { id: A, rssi: null, battPct: 2, lowVolt: true });
    r.pad.send("cube", { id: A, xy: null });
    expect(layouts()).toHaveLength(n);
    expect(cmds()).toEqual([]);
  });

  it.skipIf(!PICK_3X3)("저전압 큐브가 두고 간 창 위에 안 묶인 큐브를 놓으면 그 창을 받는다", async () => {
    r = await rig({ w3: { z: 1 } }); // w1이 w3보다 앞
    r.pad.send("diag", { id: A, rssi: null, battPct: 2, lowVolt: true });
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD).window).toBe("w1");
    expect(r.cube(C_OFF_PAD).pick).toBe("wait");
    expect(r.store.get().layout.map((p) => p.window)).toEqual(["w2"]); // 받은 창은 고르기를 기다리는 동안 배치 밖
  });

  it("빛이 보이는 큐브의 무선만 끊기면 배치에 그대로 남고 applyLayout이 없다", () => {
    const n = layouts().length;
    const before = placed();
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "down", battPct: null },
        { id: B, xy: [150, 60], link: "up", battPct: 80 },
      ],
    });
    expect(r.cube(A)).toMatchObject({ link: "down", downReason: "link", window: "w1" });
    expect(placed()).toEqual(before);
    expect(layouts()).toHaveLength(n);
    expect(cmds()).toEqual([]);
  });

  it("잠듦이면 downReason sleep, 묶임 그대로", () => {
    r.pad.send("diag", { id: A, rssi: null, battPct: 60, asleep: true });
    expect(r.cube(A)).toMatchObject({ link: "down", downReason: "sleep", window: "w1" });
    expect(cmds()).toEqual([]);
  });

  it("도크에 있던 큐브가 끊기면 downReason dock", () => {
    r.pad.send("diag", { id: A, rssi: null, battPct: 60, docked: true, charging: true });
    r.pad.send("sync", { cubes: [{ id: B, xy: [150, 60], link: "up", battPct: 80 }] });
    expect(r.cube(A)).toMatchObject({ link: "down", downReason: "dock" });
  });

  it("깨어 다시 붙으면(pad-usb의 sync) 연결로 돌아온다", () => {
    r.pad.send("diag", { id: A, rssi: null, battPct: 60, asleep: true });
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "up", battPct: 60 },
        { id: B, xy: [150, 60], link: "up", battPct: 80 },
      ],
    });
    expect(r.cube(A).link).toBe("up");
    expect(r.cube(A).downReason).toBeUndefined();
  });

  it("무선이 끊긴 큐브의 빛이 움직여도(cube xy) 연결로 보지 않고, 저전압 큐브의 저전압도 지우지 않는다", () => {
    r.pad.send("cube", { id: D_DOWN, xy: [110, 100] });
    expect(r.cube(D_DOWN)).toMatchObject({ link: "down", downReason: "link", xy: [110, 100] });
    r.pad.send("diag", { id: A, rssi: null, battPct: 2, lowVolt: true });
    r.pad.send("cube", { id: A, xy: [44, 60] }); // 꺼지기 직전 빛이 아직 보인다
    expect(r.cube(A)).toMatchObject({ link: "down", downReason: "lowVolt" });
  });

  it("무선이 끊긴 채 빛이 사라지면(lowbatt가 빠진 채 꺼짐 등) 창을 내리지도 옮기지도 않는다", () => {
    const n = layouts().length;
    const before = placed();
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "down", battPct: null },
        { id: B, xy: [150, 60], link: "up", battPct: 80 },
      ],
    });
    r.pad.send("cube", { id: A, xy: null });
    expect(r.cube(A)).toMatchObject({ xy: null, window: "w1" });
    expect(cmds()).toEqual([]);
    expect(layouts()).toHaveLength(n);
    expect(placed()).toEqual(before);
  });
});

it("맡은 창이 닫히면 큐브는 미배정(idle)이 된다", async () => {
  r = await rig();
  expect(r.cube(A).state).toBe("run");
  r.win.send("windowClosed", { hwnd: "w1" });
  expect(r.cube(A)).toMatchObject({ window: null, state: "idle" });
});

it("묶인 창 모드 큐브 5개째를 놓으면 배치는 그대로, full4 알림과 그 큐브 깜빡임", async () => {
  r = await rig();
  r.store.change((s) => {
    for (const id of ["w3", "w4", "w5"]) s.windows.find((w) => w.id === id)!.status = "linked";
    bindPlaced(s, s.cubes[2]!, "w3"); // C: 패드 밖
    bindPlaced(s, s.cubes[3]!, "w4"); // D: 패드 위(무선 끊김이지만 빛이 보인다)
    bindPlaced(s, s.cubes[4]!, "w5"); // E: 패드 밖
  });
  r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 30] });
  expect(r.store.get().layout).toHaveLength(4);
  const n = layouts().length;
  const before = r.store.get().layout;
  r.pad.send("cube", { id: "A2:F4", xy: [10, 10] });
  expect(r.store.get().layout).toEqual(before);
  expect(layouts()).toHaveLength(n);
  expect(r.store.get().notice).toMatchObject({ slot: 4, kind: "full4" });
  expect(r.pad.sent("find")).toEqual([{ cubeId: "A2:F4" }]);
});

it("core가 시작할 때 이미 패드 위인 묶인 큐브는 sync로 바로 배치된다", async () => {
  const { store, pad, win } = setup();
  seedDev(store);
  const w = fakeConn((type, payload) =>
    type === "listMonitors"
      ? [{ no: 1, primary: true, work: [0, 0, 1920, 1040] }]
      : type === "listWindows"
        ? [
            {
              hwnd: "w1",
              exe: "code.exe",
              title: "a",
              minimized: false,
              elevated: false,
              top: false,
              rect: [0, 0, 1, 1],
              z: 0,
            },
          ]
        : (payload as { items: { hwnd: string }[] }).items.map((i): ItemResult => ({ hwnd: i.hwnd, ok: true })),
  );
  await win.attach(w.conn);
  store.change((s) => bindPlaced(s, s.cubes[0]!, "w1")); // 디스크에서 살아난 묶임
  expect(store.get().layout).toEqual([]);
  const p = fakeConn();
  pad.attach(p.conn);
  p.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
  p.emit("sync", { cubes: [{ id: A, xy: [40, 60], link: "up", battPct: 80 }] });
  const last = w.sent.filter((x) => x.type === "applyLayout").at(-1)!.payload as { items: unknown[] };
  expect(last.items).toEqual([{ hwnd: "w1", rect: [0, 0, 1, 1] }]);
});

describe("패드가 다시 붙음(USB 다시 꽂음 · 패드 재시작 · pad-usb 다시 켬, I6)", () => {
  // 안 묶인 C를 빈 곳에 두고, 사용자가 메모장(w3)을 C 밑으로 옮긴 뒤 패드가 끊겼다 붙는다. pad-usb는 아무도 모르는 채 다시 시작한다
  async function replug() {
    const over: Record<string, Partial<WinInfo>> = { w3: { rect: [0.9, 0.9, 1, 1] } };
    r = await rig(over);
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD).window).toBeNull();
    over.w3!.rect = [0.3, 0.2, 0.7, 0.6];
    await vi.advanceTimersByTimeAsync(600);
    const layout = r.store.get().layout;
    const n = layouts().length;
    r.pad.close();
    const p2 = fakeConn();
    r.link.attach(p2.conn);
    p2.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
    p2.emit("sync", { cubes: [] });
    return { p2, layout, n };
  }

  it("다시 식별되는 큐브는 놓은 것으로 보지 않는다: 밑의 창에 묶지 않고 배치도 하나씩 다시 나누지 않는다", async () => {
    const { p2, layout, n } = await replug();
    expect(r.store.get().layout).toEqual(layout);
    expect(r.cube(A)).toMatchObject({ xy: [40, 60], state: "recog" });
    p2.emit("cube", { id: A, xy: [41, 60] });
    expect(r.store.get().layout).toEqual(layout);
    p2.emit("cube", { id: B, xy: [150, 60] });
    p2.emit("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD)).toMatchObject({ window: null, state: "idle", xy: [100, 50] });
    expect(r.cube(A)).toMatchObject({ window: "w1", state: "run", xy: [41, 60] });
    expect(r.store.get().layout).toEqual(layout);
    expect(layouts()).toHaveLength(n);
    expect(cmds()).toEqual([]);
    // 돌아온 뒤에는 보통처럼: 빼면 내리고 다시 놓으면 묶는다
    p2.emit("cube", { id: C_OFF_PAD, xy: null });
    p2.emit("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD).window).toBe("w3");
  });

  it("15 s 안에 돌아오지 않고 무선도 끊긴 큐브는 패드 밖으로 치되 창은 내리지도 옮기지도 않는다", async () => {
    const { p2, layout, n } = await replug();
    p2.emit("cube", { id: A, xy: [40, 60] });
    vi.advanceTimersByTime(14_999);
    expect(r.cube(B)).toMatchObject({ state: "recog", xy: [150, 60] });
    vi.advanceTimersByTime(1);
    expect(r.cube(B)).toMatchObject({ state: "recog", xy: null, window: "w2" });
    expect(r.cube(C_OFF_PAD)).toMatchObject({ state: "recog", xy: null });
    expect(r.store.get().layout).toEqual(layout);
    expect(layouts()).toHaveLength(n);
    expect(cmds()).toEqual([]);
    // 늦게 돌아와도 놓은 것이 아니다: 맡은 창은 배치에 돌아오고 안 묶인 큐브는 밑의 창에 묶이지 않는다(N2)
    p2.emit("cube", { id: B, xy: [150, 60] });
    expect(r.cube(B).state).toBe("run");
    expect(r.store.get().layout.map((l) => l.window)).toEqual(["w1", "w2"]);
    p2.emit("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD)).toMatchObject({ state: "idle", window: null });
    expect(r.store.get().layout.map((l) => l.window)).toEqual(["w1", "w2"]);
  });

  it("15 s가 지나도 무선이 붙어 있는 큐브(아직 식별 전)는 자리 · 배치를 지키며 기다린다. 끊기면 그때 패드 밖으로", async () => {
    const { p2, layout } = await replug();
    p2.emit("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "up", battPct: 80 },
        { id: B, xy: null, link: "up", battPct: 80 },
      ],
    });
    vi.advanceTimersByTime(20_000);
    expect(r.cube(B)).toMatchObject({ state: "recog", xy: [150, 60], link: "up" });
    expect(r.store.get().layout).toEqual(layout);
    p2.emit("sync", { cubes: [{ id: A, xy: [40, 60], link: "up", battPct: 80 }] });
    expect(r.cube(B)).toMatchObject({ state: "recog", xy: null, link: "down" });
    expect(cmds()).toEqual([]);
  });

  it("끊긴 동안 치워 무선만 다시 붙은 큐브는 60 s 뒤 자리를 비우고 남은 창을 다시 나눈다. 늦게 돌아와도 묶지 않는다", async () => {
    const over: Record<string, Partial<WinInfo>> = { w3: { rect: [0.9, 0.9, 1, 1] } };
    r = await rig(over);
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] }); // 안 묶인 채 패드 위
    r.pad.close();
    const p2 = fakeConn();
    r.link.attach(p2.conn);
    p2.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
    p2.emit("sync", {
      cubes: [
        { id: A, xy: null, link: "up", battPct: 50 },
        { id: B, xy: [150, 60], link: "up", battPct: 50 },
        { id: C_OFF_PAD, xy: null, link: "up", battPct: 50 },
      ],
    });
    p2.emit("cube", { id: B, xy: [150, 60] });
    p2.emit("cube", { id: A, xy: null });
    const n = layouts().length;
    await vi.advanceTimersByTimeAsync(59_999);
    expect(r.cube(A)).toMatchObject({ state: "recog", xy: [40, 60], link: "up" });
    expect(r.store.get().layout.map((l) => l.window)).toEqual(["w1", "w2"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(r.cube(A)).toMatchObject({ state: "recog", xy: null, window: "w1" });
    expect(r.cube(C_OFF_PAD)).toMatchObject({ state: "recog", xy: null });
    expect(r.store.get().layout).toEqual([{ window: "w2", rect: [0, 0, 1, 1] }]);
    expect(layouts()).toHaveLength(n + 1);
    expect(cmds()).toEqual([]);
    // 나중에 다시 놓여도 놓은 것으로 보지 않는다: 안 묶인 C는 밑의 창(메모장)에 묶이지 않는다
    over.w3!.rect = [0.3, 0.2, 0.7, 0.6];
    await vi.advanceTimersByTimeAsync(300);
    p2.emit("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD)).toMatchObject({ state: "idle", window: null });
    p2.emit("cube", { id: A, xy: [40, 60] }); // 맡은 창은 배치에 돌아온다
    expect(r.store.get().layout.map((l) => l.window)).toEqual(["w1", "w2"]);
  });

  it("끊긴 동안 30 mm 넘게 옮겨진 채 돌아오면 옮긴 것으로 보고 다시 나눈다(묶지는 않는다)", async () => {
    const { p2, layout } = await replug();
    p2.emit("cube", { id: A, xy: [60, 60] }); // 20 mm: 끊기기 전 자리
    expect(r.store.get().layout).toEqual(layout);
    p2.emit("cube", { id: B, xy: [150, 60] });
    p2.emit("cube", { id: A, xy: [60, 60] });
    // A가 B 오른쪽으로 옮겨져 있었다
    r.pad.close();
    const p3 = fakeConn();
    r.link.attach(p3.conn);
    p3.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
    p3.emit("sync", { cubes: [] });
    p3.emit("cube", { id: B, xy: [150, 60] });
    p3.emit("cube", { id: A, xy: [190, 60] });
    expect(r.store.get().layout.map((l) => [l.window, l.rect[0] < 0.5 ? "left" : "right"])).toEqual([
      ["w1", "right"],
      ["w2", "left"],
    ]);
    expect(r.cube(C_OFF_PAD).window).toBeNull();
  });
});

describe("앱을 다시 켜기: 묶임 · 아이콘은 디스크에서 살아난다", () => {
  const W = (hwnd: string, exe: string, rect: WinInfo["rect"] = [0, 0, 1, 1]): WinInfo => ({
    hwnd,
    exe,
    title: hwnd,
    minimized: false,
    elevated: false,
    top: false,
    rect,
    z: 0,
  });
  const driver = (list: WinInfo[]) =>
    fakeConn((type, payload) =>
      type === "listMonitors"
        ? [{ no: 1, primary: true, work: [0, 0, 1920, 1040] }]
        : type === "listWindows"
          ? list
          : type === "applyLayout"
            ? (payload as { items: { hwnd: string }[] }).items.map((i): ItemResult => ({ hwnd: i.hwnd, ok: true }))
            : null,
    );
  const lastLayout = (w: ReturnType<typeof fakeConn>) =>
    (w.sent.filter((x) => x.type === "applyLayout").at(-1)?.payload as { items: unknown[] } | undefined)?.items;

  // 첫 실행: 큐브 A를 메모장(w3) 위에 놓아 묶고 아이콘을 star로 바꾼 뒤 끈다
  async function firstRun(dir: string) {
    const { store, pad, win } = setup();
    expect(attachPersist(store, dir)).toBe(false);
    seedDev(store);
    await win.attach(driver([W("w3", "notepad.exe", [0, 0, 0.5, 1]), W("w9", "mspaint.exe", [0.5, 0, 1, 1])]).conn);
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
    p.emit("sync", { cubes: [{ id: A, xy: null, link: "up", battPct: 80 }] });
    p.emit("cube", { id: A, xy: [40, 60] });
    expect(store.get().cubes[0]!.window).toBe("w3");
    store.change((s) => void (s.cubes[0]!.icon = "star"));
  }

  // 다시 켬: 새 store를 디스크에서 만들고, 창 프로그램 · 패드(pad-usb도 다시 켜져 아무도 모름)가 차례로 붙는다
  async function restart(dir: string, list: WinInfo[]) {
    const b = setup();
    expect(attachPersist(b.store, dir)).toBe(true);
    const w = driver(list);
    await b.win.attach(w.conn);
    const p = fakeConn();
    b.pad.attach(p.conn);
    p.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
    p.emit("sync", { cubes: [] });
    p.emit("sync", { cubes: [{ id: A, xy: null, link: "up", battPct: 80 }] });
    p.emit("cube", { id: A, xy: [40, 60] }); // 식별로 확정
    return { ...b, w, cubeA: () => b.store.get().cubes.find((c) => c.mac4 === A)! };
  }

  it("같은 창이 그대로 있으면 묶임이 살아나고 확정되는 대로 배치된다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cs-restart-"));
    await firstRun(dir);
    const r2 = await restart(dir, [W("w3", "notepad.exe", [0, 0, 0.5, 1]), W("w9", "mspaint.exe", [0.5, 0, 1, 1])]);
    expect(r2.cubeA()).toMatchObject({ window: "w3", icon: "star", state: "run" });
    expect(r2.store.get().windows.find((x) => x.id === "w3")!.owner).toBe("A");
    expect(lastLayout(r2.w)).toEqual([{ hwnd: "w3", rect: [0, 0, 1, 1] }]);
  });

  it("그 창이 없어졌으면 묶임을 풀고 아무 창도 옮기지 않는다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cs-restart-"));
    await firstRun(dir);
    const r2 = await restart(dir, [W("w9", "mspaint.exe", [0.5, 0, 1, 1])]);
    expect(r2.cubeA()).toMatchObject({ window: null, icon: "star", state: "idle" });
    expect(lastLayout(r2.w) ?? []).toEqual([]);
  });

  it("끌 때 패드 위였던 안 묶인 큐브는 다시 켠 뒤 식별돼도 밑의 창에 묶지 않는다. 그 뒤 놓으면 묶는다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cs-restart-"));
    await firstRun(dir);
    // C(안 묶임)도 패드 위 빈 곳에 있었다
    {
      const b = setup();
      attachPersist(b.store, dir);
      await b.win.attach(driver([W("w3", "notepad.exe", [0, 0, 0.5, 1])]).conn);
      const p = fakeConn();
      b.pad.attach(p.conn);
      p.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
      p.emit("sync", {
        cubes: [
          { id: A, xy: [40, 60], link: "up", battPct: 80 },
          { id: C_OFF_PAD, xy: [150, 60], link: "up", battPct: 80 },
        ],
      });
      expect(b.store.get().cubes.find((c) => c.mac4 === C_OFF_PAD)!.window).toBeNull();
    }
    // 다시 켜니 C 밑에 그림판(w9)이 있다
    const r2 = await restart(dir, [W("w3", "notepad.exe", [0, 0, 0.5, 1]), W("w9", "mspaint.exe", [0.5, 0, 1, 1])]);
    const p = fakeConn();
    r2.pad.attach(p.conn);
    p.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
    p.emit("cube", { id: C_OFF_PAD, xy: [150, 60] });
    const c = () => r2.store.get().cubes.find((x) => x.mac4 === C_OFF_PAD)!;
    expect(c()).toMatchObject({ window: null, state: "idle" });
    p.emit("cube", { id: C_OFF_PAD, xy: null });
    p.emit("cube", { id: C_OFF_PAD, xy: [150, 60] });
    expect(c().window).toBe("w9");
  });

  it("같은 창 번호를 다른 프로그램 창이 쓰면(PC를 다시 켬) 묶지 않는다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cs-restart-"));
    await firstRun(dir);
    const r2 = await restart(dir, [W("w3", "code.exe", [0.6, 0, 1, 1]), W("w9", "mspaint.exe", [0.6, 0, 1, 1])]);
    expect(r2.cubeA().window).toBeNull();
    expect(r2.store.get().windows.find((x) => x.id === "w3")!.owner).toBeNull();
    expect(lastLayout(r2.w) ?? []).toEqual([]);
  });
});
