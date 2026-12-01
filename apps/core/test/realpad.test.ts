import type { ItemResult, WinInfo } from "@cubespace/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindWindow } from "../src/bind";
import { seedDev } from "../src/seed";
import { fakeConn } from "./fakeConn";
import { A, B, C_OFF_PAD, D_DOWN, rig, setup } from "./rig";

// 실물 패드(pad-usb)가 보내는 두드림 · 놓기 · 배터리 · 시작 때 sync를 core가 어떻게 받는지(스펙 6.2 · 6.5 · 6.7절)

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
    expect(placed().map(([w]) => w)).toEqual(["w2"]);
    r.pad.send("tap", { id: A });
    expect(r.cube(A).mode).toBe("window");
    expect(win("w1").status).toBe("linked");
    expect(placed().map(([w]) => w)).toEqual(["w1", "w2"]);
  });

  it("끊김 · 패드 밖 · 고르는 중이면 그대로", () => {
    r.pad.send("tap", { id: D_DOWN });
    r.pad.send("tap", { id: C_OFF_PAD });
    r.pad.send("turn", { id: A, dir: "cw" });
    expect(r.store.get().picker?.slot).toBe(0);
    r.pad.send("tap", { id: A });
    expect([r.cube(D_DOWN), r.cube(C_OFF_PAD), r.cube(A)].map((c) => c.mode)).toEqual(["window", "window", "window"]);
    expect(cmds()).toEqual([]);
  });
});

describe("놓아 묶기", () => {
  it("안 묶인 창 모드 큐브를 보이는 안 묶인 창 위에 놓으면 그 창에 묶이고, 하나면 화면을 채운다", async () => {
    r = await rig();
    r.pad.send("cube", { id: A, xy: null });
    r.pad.send("cube", { id: B, xy: null });
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD)).toMatchObject({ window: "w3", state: "run" });
    expect(win("w3")).toMatchObject({ owner: "C", status: "linked" });
    expect(placed()).toEqual([["w3", [0, 0, 1, 1]]]);
    expect(layouts().at(-1)!.items).toEqual([{ hwnd: "w3", rect: [0, 0, 1, 1] }]);
  });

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

describe("배터리 · 무선 · 잠듦 (스펙 6.7)", () => {
  beforeEach(async () => (r = await rig()));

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

  it("저전압 큐브가 두고 간 창 위에 안 묶인 큐브를 놓으면 그 창을 받는다", async () => {
    r = await rig({ w3: { z: 1 } }); // w1이 w3보다 앞
    r.pad.send("diag", { id: A, rssi: null, battPct: 2, lowVolt: true });
    r.pad.send("cube", { id: C_OFF_PAD, xy: [100, 50] });
    expect(r.cube(C_OFF_PAD).window).toBe("w1");
    expect(r.store.get().layout.map((p) => p.window)).toEqual(["w2", "w1"]);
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

  it("다시 놓이면 연결로 돌아온다", () => {
    r.pad.send("diag", { id: A, rssi: null, battPct: 60, asleep: true });
    r.pad.send("cube", { id: A, xy: [40, 60] });
    expect(r.cube(A).link).toBe("up");
    expect(r.cube(A).downReason).toBeUndefined();
  });
});

it("묶인 창 모드 큐브 5개째를 놓으면 배치는 그대로, full4 알림과 그 큐브 깜빡임", async () => {
  r = await rig();
  r.store.change((s) => {
    for (const id of ["w3", "w4", "w5"]) s.windows.find((w) => w.id === id)!.status = "linked";
    bindWindow(s, s.cubes[2]!, "w3"); // C: 패드 밖
    bindWindow(s, s.cubes[3]!, "w4"); // D: 패드 위(무선 끊김이지만 빛이 보인다)
    bindWindow(s, s.cubes[4]!, "w5"); // E: 패드 밖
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
  store.change((s) => bindWindow(s, s.cubes[0]!, "w1")); // 디스크에서 살아난 묶임
  expect(store.get().layout).toEqual([]);
  const p = fakeConn();
  pad.attach(p.conn);
  p.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
  p.emit("sync", { cubes: [{ id: A, xy: [40, 60], link: "up", battPct: 80 }] });
  const last = w.sent.filter((x) => x.type === "applyLayout").at(-1)!.payload as { items: unknown[] };
  expect(last.items).toEqual([{ hwnd: "w1", rect: [0, 0, 1, 1] }]);
});
