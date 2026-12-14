import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemResult, LayoutItem, WinInfo } from "@cubespace/protocol";
import { bindPlaced, A, B, setup } from "./rig";
import { seedDev } from "../src/seed";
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
    expect(win.geometry().get("w1")).toMatchObject({ rect: [0, 0, 0.5, 1], z: 1, minimized: false });
    expect(win.geometry().get("w2")).toMatchObject({ rect: [0, 0, 1, 1], z: 0, minimized: false });

    list = [info("w1", { rect: [0.5, 0, 1, 1], z: 0, minimized: true })];
    await vi.advanceTimersByTimeAsync(250);
    expect(win.geometry().get("w1")).toMatchObject({ rect: [0.5, 0, 1, 1], z: 0, minimized: true });
    expect(win.geometry().has("w2")).toBe(false);
    expect(win.geometry().get("w1")?.exe).toBe(list[0]!.exe); // 알림 앱의 창을 찾으려고 exe도 내준다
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

  it("옛 드라이버의 첫 창 목록과 닫힘 사건이 새 연결의 창을 바꾸지 않는다", async () => {
    const { store, win } = setup();
    let answer!: (list: WinInfo[]) => void;
    const late = new Promise<WinInfo[]>((resolve) => {
      answer = resolve;
    });
    const monitors = [{ no: 1, primary: true, work: [0, 0, 1920, 1040] }];
    const old = fakeConn((type) => (type === "listWindows" ? late : monitors));
    const fresh = fakeConn((type) =>
      type === "listMonitors" ? monitors : type === "listWindows" ? [info("new")] : [],
    );
    const attaching = win.attach(old.conn);
    await vi.advanceTimersByTimeAsync(0);
    await win.attach(fresh.conn);
    old.emit("windowClosed", { hwnd: "new" });
    answer([info("old")]);
    await attaching;
    expect(store.get().windows.map((w) => w.id)).toEqual(["new"]);
    expect(fresh.sent.filter((m) => m.type === "applyLayout")).toHaveLength(1);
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
    // 붙을 때 · 첫 배치 답 직후(#44) · 250 ms 주기
    expect(asked(w)).toEqual([2, 2, 2]);
  });

  it("패드 옆 버튼을 누르면 다음 모니터로(끝에서 처음으로), 바로 그 모니터의 창 목록을 다시 읽고 배치도 옮긴다", async () => {
    const { store, win, pad } = setup();
    const w = driver();
    await win.attach(w.conn);
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("padButton", {});
    await vi.advanceTimersByTimeAsync(400); // 더블클릭을 기다린 뒤 모니터가 바뀐다
    expect(store.get().monitor.no).toBe(3);
    await vi.advanceTimersByTimeAsync(10);
    expect(asked(w).at(-1)).toBe(3);
    expect((w.sent.filter((x) => x.type === "applyLayout").at(-1)!.payload as { monitor: number }).monitor).toBe(3);
    p.emit("padButton", {});
    await vi.advanceTimersByTimeAsync(400); // 더블클릭을 기다린 뒤 모니터가 바뀐다
    expect(store.get().monitor.no).toBe(1);
    p.emit("padButton", {});
    await vi.advanceTimersByTimeAsync(400); // 더블클릭을 기다린 뒤 모니터가 바뀐다
    expect(store.get().monitor.no).toBe(2);
  });

  it("창 프로그램이 다시 붙어도 고른 모니터를 지킨다. 그 모니터가 없어졌으면 주 모니터로", async () => {
    const { store, win, pad } = setup();
    await win.attach(driver().conn);
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("padButton", {});
    await vi.advanceTimersByTimeAsync(400); // 더블클릭을 기다린 뒤 모니터가 바뀐다
    expect(store.get().monitor.no).toBe(3);
    await win.attach(driver().conn);
    expect(store.get().monitor.no).toBe(3);
    const two = fakeConn((type) =>
      type === "listMonitors" ? MONITORS.slice(0, 2) : type === "listWindows" ? [info("w1")] : null,
    );
    await win.attach(two.conn);
    expect(store.get().monitor).toEqual({ no: 2, count: 2, work: [0, 0, 1920, 1040] });
  });

  it("모니터를 아직 모르면(창 프로그램 없음) 버튼은 아무 일도 하지 않는다. 한 번 두드림도 아직 뜻이 없다", async () => {
    const { store, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    const before = store.get();
    p.emit("padButton", {});
    await vi.advanceTimersByTimeAsync(400); // 더블클릭을 기다린 뒤 모니터가 바뀐다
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
    const waits: { ok: (results?: ItemResult[]) => void; fail: (e: Error) => void }[] = [];
    const w = fakeConn((type, payload) => {
      if (type === "listMonitors") return MON;
      if (type === "listWindows") return [info("w1"), info("w2")];
      if (type !== "applyLayout") return null;
      const results = (payload as { items: LayoutItem[] }).items.map((i) => ({ hwnd: i.hwnd, ok: true }));
      return held ? new Promise((ok, fail) => waits.push({ ok: (reply) => ok(reply ?? results), fail })) : results;
    });
    const layouts = () =>
      w.sent.filter((x) => x.type === "applyLayout").map((x) => (x.payload as { items: LayoutItem[] }).items);
    return { ...w, hold: () => void (held = true), waits, layouts };
  };

  async function twoCubes() {
    const { store, win, pad } = setup();
    seedDev(store);
    const w = slow();
    await win.attach(w.conn);
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "up", battPct: 80 },
        { id: B, xy: [150, 60], link: "up", battPct: 80 },
      ],
    });
    store.change((s) => {
      bindPlaced(s, s.cubes[0]!, "w1");
      bindPlaced(s, s.cubes[1]!, "w2");
    });
    await vi.advanceTimersByTimeAsync(0);
    return { store, win, w, p, move: (x: number) => p.emit("cube", { id: A, xy: [x, 60] }) };
  }

  const raises = (w: ReturnType<typeof slow>) =>
    w.sent.filter((x) => x.type === "applyLayout").map((x) => (x.payload as { raise?: string[] }).raise);

  it("배치에 새로 들어온 창만 옮긴 뒤 앞으로 올리도록 raise에 담는다(#39)", async () => {
    const { w, move } = await twoCubes();
    const flat = raises(w).flat();
    expect(flat).toContain("w1");
    expect(flat).toContain("w2");
    const n = raises(w).length;
    move(90); // 같은 창을 옮기기만 하면 올리지 않는다
    await vi.advanceTimersByTimeAsync(0);
    expect(raises(w).length).toBeGreaterThan(n);
    expect(
      raises(w)
        .slice(n)
        .every((r) => r === undefined),
    ).toBe(true);
  });

  it("배치 답을 받으면 다음 주기를 기다리지 않고 곧바로 창 자리를 읽는다(#44)", async () => {
    const { w, move } = await twoCubes();
    await vi.advanceTimersByTimeAsync(100); // 주기 중간: 다음 읽기까지 150 ms 남음
    w.hold();
    move(90);
    const before = polls(w);
    w.waits[0]!.ok();
    await vi.advanceTimersByTimeAsync(0);
    expect(polls(w)).toBe(before + 1);
    // 그 뒤로는 다시 250 ms 주기
    await vi.advanceTimersByTimeAsync(249);
    expect(polls(w)).toBe(before + 1);
    await vi.advanceTimersByTimeAsync(1);
    expect(polls(w)).toBe(before + 2);
  });

  it("곧바로 읽기 뒤에 느려도 쉬지 않고 읽지 않는다(늘리기는 250 ms부터)", async () => {
    const { win, store } = setup({ slowMs: 2 });
    const w = fakeConn((type) => {
      if (type === "listWindows") vi.advanceTimersByTime(5);
      return type === "listWindows"
        ? [info("w1")]
        : type === "listMonitors"
          ? [{ no: 1, primary: true, work: [0, 0, 1920, 1040] }]
          : [];
    });
    await win.attach(w.conn);
    store.change((s) => void (s.layout = [{ window: "w1", rect: [0, 0, 1, 1] }])); // 배치 답 → 곧바로 읽기
    await vi.advanceTimersByTimeAsync(0);
    const n = polls(w);
    await vi.advanceTimersByTimeAsync(499);
    expect(polls(w)).toBe(n); // 느린 읽기 뒤라 500 ms를 기다린다
    await vi.advanceTimersByTimeAsync(1);
    expect(polls(w)).toBe(n + 1);
  });

  it("Windows 기본값: 한 번 읽기가 5 ms여도 주기를 늘리지 않는다(#44)", async () => {
    const { win } = setup();
    const w = fakeConn((type) => {
      if (type === "listWindows") vi.advanceTimersByTime(5);
      return type === "listWindows" ? [info("w1")] : [];
    });
    await win.attach(w.conn);
    const n = polls(w);
    await vi.advanceTimersByTimeAsync(260);
    expect(polls(w)).toBe(n + 1);
    await vi.advanceTimersByTimeAsync(260);
    expect(polls(w)).toBe(n + 2);
  });

  it("빠르게 선을 여러 번 밀면 옛 자리의 실패는 최신 배치에서 창을 빼지 않는다", async () => {
    const { w, store, move } = await twoCubes();
    w.hold();
    move(90);
    move(100);
    move(110);
    const target = structuredClone(store.get().layout);
    w.waits[0]!.ok([{ hwnd: "w1", ok: false, error: "이전 자리 실패" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.get().layout).toEqual(target);
    expect(store.get().windows[0]!.status).toBe("linked");
    expect(w.layouts().at(-1)).toEqual(target.map((l) => ({ hwnd: l.window, rect: l.rect })));
  });

  it("큐브를 뺀 뒤 도착한 실패는 최소화 상태와 남은 창을 보존한다", async () => {
    const { w, store, move, p } = await twoCubes();
    w.hold();
    move(90);
    p.emit("cube", { id: A, xy: null });
    w.waits[0]!.ok([{ hwnd: "w1", ok: false, error: "이전 자리 실패" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.get().windows[0]!.status).toBe("minimized");
    expect(w.layouts().at(-1)).toEqual([{ hwnd: "w2", rect: [0, 0, 1, 1] }]);
  });

  it.each([false, true])(
    "저전압으로 풀린 창에는 옛 오류와 대기 중이던 배치를 적용하지 않는다 (대기 %s)",
    async (queued) => {
      const { w, store, move, p } = await twoCubes();
      w.hold();
      move(90);
      if (queued) move(100);
      const target = structuredClone(store.get().layout);
      p.emit("diag", { id: A, rssi: null, battPct: 2, lowVolt: true });
      w.waits[0]!.ok([{ hwnd: "w1", ok: false, error: "지난 배치" }]);
      await vi.advanceTimersByTimeAsync(0);
      expect(store.get().windows[0]).toMatchObject({ status: "linked", owner: null });
      expect(store.get().layout).toEqual(target);
      if (queued) expect(w.layouts().at(-1)).toEqual([{ hwnd: "w2", rect: target[1]!.rect }]);
    },
  );

  it.each(["lowVolt", "radio"])("배치 그림이 그대로인 %s 해제는 빠진 창의 지연 보정만 취소한다", async (reason) => {
    const { w, store, p } = await twoCubes();
    const layout = store.get().layout;
    const count = w.layouts().length;
    if (reason === "lowVolt") p.emit("diag", { id: A, rssi: null, battPct: 2, lowVolt: true });
    else {
      p.emit("sync", {
        cubes: [
          { id: A, xy: [40, 60], link: "down", battPct: 80 },
          { id: B, xy: [150, 60], link: "up", battPct: 80 },
        ],
      });
      p.emit("cube", { id: A, xy: null });
    }
    await vi.advanceTimersByTimeAsync(700);
    expect(w.sent.filter((m) => m.type === "cancelPlacement").map((m) => m.payload)).toEqual([{ hwnds: ["w1"] }]);
    expect(w.layouts()).toHaveLength(count);
    expect(store.get().layout).toEqual(layout);
  });

  it("드라이버가 다시 붙으면 밀어 둔 경계선을 한 번 복원하고 옛 연결의 늦은 실패는 버린다", async () => {
    const { w, win, store, move } = await twoCubes();
    w.hold();
    move(90);
    const target = structuredClone(store.get().layout);
    const fresh = slow();
    w.conn.close();
    await win.attach(fresh.conn);
    await vi.advanceTimersByTimeAsync(0);
    w.waits[0]!.ok([{ hwnd: "w1", ok: false, error: "옛 연결" }]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.get().windows[0]!.status).toBe("linked");
    expect(store.get().layout).toEqual(target);
    expect(fresh.layouts()).toEqual([target.map((l) => ({ hwnd: l.window, rect: l.rect }))]);
  });

  it("성공 응답과 정지한 큐브의 같은 좌표가 배치나 불필요한 성공 스냅샷을 추가하지 않는다", async () => {
    const { w, store, move } = await twoCubes();
    w.hold();
    move(90);
    const writes = vi.fn();
    const unsub = store.subscribe(writes);
    const n = w.layouts().length;
    w.waits[0]!.ok();
    await vi.advanceTimersByTimeAsync(0);
    expect(writes).not.toHaveBeenCalled();
    for (let i = 0; i < 10; i++) move(90);
    await vi.advanceTimersByTimeAsync(1000);
    expect(w.layouts()).toHaveLength(n);
    unsub();
  });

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
