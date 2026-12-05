import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayoutItem, WinInfo } from "@cubespace/protocol";
import { setup } from "./rig";
import { fakeConn } from "./fakeConn";

const info = (hwnd: string, more: Partial<WinInfo> = {}): WinInfo => ({
  hwnd,
  exe: "code.exe",
  title: hwnd,
  minimized: false,
  elevated: false,
  top: false,
  rect: [0, 0, 1, 1],
  z: 0,
  ...more,
});

const polls = (w: ReturnType<typeof fakeConn>) => w.sent.filter((x) => x.type === "listWindows").length;

describe("winLink 창 자리", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("listWindows의 rect · z · 최소화를 geometry()로 내주고 250 ms마다 갱신한다", async () => {
    const { win } = setup();
    let list = [info("w1", { rect: [0, 0, 0.5, 1], z: 1 }), info("w2", { z: 0 })];
    const w = fakeConn((type) => (type === "listWindows" ? list : []));
    await win.attach(w.conn);
    expect(win.geometry().get("w1")).toEqual({ rect: [0, 0, 0.5, 1], z: 1, minimized: false });
    expect(win.geometry().get("w2")).toEqual({ rect: [0, 0, 1, 1], z: 0, minimized: false });

    list = [info("w1", { rect: [0.5, 0, 1, 1], z: 0, minimized: true })];
    await vi.advanceTimersByTimeAsync(250);
    expect(win.geometry().get("w1")).toEqual({ rect: [0.5, 0, 1, 1], z: 0, minimized: true });
    expect(win.geometry().has("w2")).toBe(false);
  });

  it("끊기면 주기를 멈추고 다시 붙으면 다시 돈다", async () => {
    const { win } = setup();
    const w = fakeConn((type) => (type === "listWindows" ? [info("w1")] : []));
    await win.attach(w.conn);
    await vi.advanceTimersByTimeAsync(250);
    expect(polls(w)).toBe(2);

    expect(win.geometry().size).toBe(1);
    w.conn.close();
    expect(win.geometry().size).toBe(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(polls(w)).toBe(2);

    const w2 = fakeConn((type) => (type === "listWindows" ? [info("w1")] : []));
    await win.attach(w2.conn);
    await vi.advanceTimersByTimeAsync(250);
    expect(polls(w2)).toBe(2);
  });

  it("한 번이 2 ms를 넘으면 주기를 늘린다", async () => {
    const { win } = setup({ slowMs: 2 });
    const w = fakeConn((type) => {
      if (type === "listWindows") vi.advanceTimersByTime(5);
      return type === "listWindows" ? [info("w1")] : [];
    });
    await win.attach(w.conn);
    await vi.advanceTimersByTimeAsync(250);
    expect(polls(w)).toBe(2);
    await vi.advanceTimersByTimeAsync(250);
    expect(polls(w)).toBe(2); // 250 ms로는 다음 호출이 안 온다
  });
});

describe("고른 모니터(12/01 결정, I7)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // 번호는 왼쪽부터: 1 = 왼쪽 보조, 2 = 주 모니터, 3 = 오른쪽 보조
  const MONITORS = [
    { no: 1, primary: false, work: [-1920, 0, 1920, 1040] },
    { no: 2, primary: true, work: [0, 0, 1920, 1040] },
    { no: 3, primary: false, work: [1920, 0, 1920, 1040] },
  ];
  const driver = () =>
    fakeConn((type, payload) =>
      type === "listMonitors"
        ? MONITORS
        : type === "listWindows"
          ? [info("w1")]
          : type === "applyLayout"
            ? (payload as { items: { hwnd: string }[] }).items.map((i) => ({ hwnd: i.hwnd, ok: true }))
            : null,
    );
  const asked = (w: ReturnType<typeof fakeConn>) =>
    w.sent.filter((x) => x.type === "listWindows").map((x) => (x.payload as { monitor: number }).monitor);

  it("처음 붙을 때 고른 모니터는 주 모니터다. 창 목록은 그 모니터 기준으로 받는다", async () => {
    const { store, win } = setup();
    const w = driver();
    await win.attach(w.conn);
    expect(store.get().monitor).toEqual({ no: 2, count: 3, work: [0, 0, 1920, 1040] });
    await vi.advanceTimersByTimeAsync(250);
    expect(asked(w)).toEqual([2, 2]);
  });

  it("패드 옆 버튼을 누르면 다음 모니터로(끝에서 처음으로), 바로 그 모니터의 창 목록을 다시 읽고 배치도 옮긴다", async () => {
    const { store, win, pad } = setup();
    const w = driver();
    await win.attach(w.conn);
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("padButton", {});
    expect(store.get().monitor.no).toBe(3);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked(w).at(-1)).toBe(3);
    expect((w.sent.filter((x) => x.type === "applyLayout").at(-1)!.payload as { monitor: number }).monitor).toBe(3);
    p.emit("padButton", {});
    expect(store.get().monitor.no).toBe(1);
    p.emit("padButton", {});
    expect(store.get().monitor.no).toBe(2);
  });

  it("창 프로그램이 다시 붙어도 고른 모니터를 지킨다. 그 모니터가 없어졌으면 주 모니터로", async () => {
    const { store, win, pad } = setup();
    await win.attach(driver().conn);
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("padButton", {});
    expect(store.get().monitor.no).toBe(3);
    await win.attach(driver().conn);
    expect(store.get().monitor.no).toBe(3);
    const two = fakeConn((type) =>
      type === "listMonitors" ? MONITORS.slice(0, 2) : type === "listWindows" ? [info("w1")] : null,
    );
    await win.attach(two.conn);
    expect(store.get().monitor).toEqual({ no: 2, count: 2, work: [0, 0, 1920, 1040] });
  });

  it("모니터를 아직 모르면(창 프로그램 없음) 버튼은 아무 일도 하지 않는다. 한 번 두드림도 아직 뜻이 없다", () => {
    const { store, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    const before = store.get();
    p.emit("padButton", {});
    p.emit("tap1", { id: "A2:F0" });
    expect(store.get().monitor).toEqual(before.monitor);
  });
});

describe("배치 요청은 한 번에 하나(끄는 동안 요청이 쌓이지 않게)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const MON = [{ no: 1, primary: true, work: [0, 0, 1920, 1040] }];
  const items = (x: number): LayoutItem[] => [{ hwnd: "w1", rect: [0, 0, x, 1] }];
  const moveTo = (store: ReturnType<typeof setup>["store"], x: number) =>
    store.change((s) => void (s.layout = [{ window: "w1", rect: [0, 0, x, 1] }]));
  // hold() 뒤의 applyLayout 답은 붙잡아 두고 waits로 하나씩 푼다(성공 · 실패)
  const slow = () => {
    let held = false;
    const waits: { ok: () => void; fail: (e: Error) => void }[] = [];
    const w = fakeConn((type, payload) => {
      if (type === "listMonitors") return MON;
      if (type === "listWindows") return [info("w1")];
      if (type !== "applyLayout") return null;
      const results = (payload as { items: LayoutItem[] }).items.map((i) => ({ hwnd: i.hwnd, ok: true }));
      return held ? new Promise((ok, fail) => waits.push({ ok: () => ok(results), fail })) : results;
    });
    const layouts = () =>
      w.sent.filter((x) => x.type === "applyLayout").map((x) => (x.payload as { items: LayoutItem[] }).items);
    return { ...w, hold: () => void (held = true), waits, layouts };
  };

  it("답을 기다리는 동안 배치가 세 번 바뀌면 첫 것과 마지막 것만 보낸다", async () => {
    const { store, win } = setup();
    const w = slow();
    await win.attach(w.conn);
    await vi.advanceTimersByTimeAsync(0);
    const before = w.layouts().length;
    w.hold();
    for (const x of [0.3, 0.5, 0.7]) moveTo(store, x);
    await vi.advanceTimersByTimeAsync(0);
    expect(w.layouts().slice(before)).toEqual([items(0.3)]);
    w.waits[0]!.ok();
    await vi.advanceTimersByTimeAsync(0);
    expect(w.layouts().slice(before)).toEqual([items(0.3), items(0.7)]);
  });

  it("답이 실패여도 기다리던 배치를 보낸다", async () => {
    const { store, win } = setup();
    const w = slow();
    await win.attach(w.conn);
    await vi.advanceTimersByTimeAsync(0);
    const before = w.layouts().length;
    w.hold();
    moveTo(store, 0.3);
    moveTo(store, 0.7);
    await vi.advanceTimersByTimeAsync(0);
    expect(w.layouts().slice(before)).toEqual([items(0.3)]);
    w.waits[0]!.fail(new Error("배치 오류"));
    await vi.advanceTimersByTimeAsync(0);
    expect(w.layouts().slice(before)).toEqual([items(0.3), items(0.7)]);
  });

  it("기다리는 동안 끊기고 새로 붙으면 옛 대기는 어느 연결로도 나가지 않는다", async () => {
    const { store, win } = setup();
    const w = slow();
    await win.attach(w.conn);
    await vi.advanceTimersByTimeAsync(0);
    const before = w.layouts().length;
    w.hold();
    moveTo(store, 0.3);
    moveTo(store, 0.7);
    w.conn.close();
    const w2 = slow();
    await win.attach(w2.conn);
    await vi.advanceTimersByTimeAsync(0);
    const fresh = w2.layouts(); // 새 연결 기준으로 붙을 때 보낸 것
    w.waits[0]!.fail(new Error("연결 끊김"));
    await vi.advanceTimersByTimeAsync(0);
    expect(w.layouts().slice(before)).toEqual([items(0.3)]);
    expect(w2.layouts()).toEqual(fresh);
    expect(fresh.some((l) => JSON.stringify(l) === JSON.stringify(items(0.7)))).toBe(false);
  });
});
