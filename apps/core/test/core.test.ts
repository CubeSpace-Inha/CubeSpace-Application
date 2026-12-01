import { afterEach, describe, expect, it, vi } from "vitest";
import { PAD_CHECK, type PadCube } from "@cubespace/protocol";
import { bindWindow } from "../src/bind";
import { seedDev } from "../src/seed";
import { computeLayout, createStore, emptySnapshot } from "../src/store";
import { fakeConn } from "./fakeConn";
import { setup } from "./rig";

const flush = () => new Promise((r) => setTimeout(r, 0));

const cubes: PadCube[] = [
  { id: "A2:F0", xy: [40, 60], link: "up", battPct: 82 },
  { id: "A2:F1", xy: [150, 60], link: "up", battPct: 25 },
];

type Pad = ReturnType<typeof fakeConn>;
type Api = ReturnType<typeof setup>["api"];

// 장치 추가로 등록: 확인점에 올렸다가 sync 때 자리로 되돌린다
async function register(api: Api, p: Pad, ids: string[]) {
  await api.startPairing();
  for (const id of ids) {
    p.emit("cube", { id, xy: PAD_CHECK.xy });
    p.emit("cube", { id, xy: cubes.find((c) => c.id === id)!.xy });
  }
  await api.stopPairing();
}

describe("core", () => {
  afterEach(() => vi.useRealTimers());

  it("처음에는 큐브가 없고 패드가 끊겨 있다", () => {
    const s = createStore().get();
    expect(s.cubes).toEqual([]);
    expect(s.pad.session).toBe("lost");
    expect(s.notices).toEqual([{ code: "padLost" }]);
  });

  it("빈 스냅샷에 설정 값의 처음 값이 있고 profiles는 없다", () => {
    const s = emptySnapshot();
    expect(s.settings.prefs).toEqual({
      dropBind: true,
      askInstall: true,
      webTools: false,
      autoStart: true,
      tray: true,
      usageLog: false,
      padLed: 60,
      cubeLed: 80,
    });
    expect(s.skills).toEqual([]);
    expect("profiles" in s).toBe(false);
    expect("cubes" in s.settings).toBe(false);
  });

  it("seedDev는 큐브 6개를 mac4 A2:F0~A2:F5로 등록한다", () => {
    const store = createStore();
    seedDev(store);
    expect(store.get().cubes.map((c) => c.mac4)).toEqual(["A2:F0", "A2:F1", "A2:F2", "A2:F3", "A2:F4", "A2:F5"]);
  });

  it("패드가 붙으면 알림이 사라지고, 확인점에 올린 순서로 등록된다", async () => {
    const { store, api, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
    p.emit("sync", { cubes });
    expect(store.get().pad).toMatchObject({ session: "up", fw: "a1b2" });
    expect(store.get().notices).toEqual([]);

    await register(api, p, ["A2:F0", "A2:F1"]);
    expect(store.get().cubes.map((c) => [c.name, c.mac4, c.battLevel])).toEqual([
      ["A", "A2:F0", "ok"],
      ["B", "A2:F1", "low30"],
    ]);

    // 큐브를 들면 유예 동안 자리는 그대로이고 들림, 유예가 지나면 패드 밖.
    // 패드가 끊기면 lost: 판정을 멈추고 큐브는 그대로 둔다
    vi.useFakeTimers();
    p.emit("cube", { id: "A2:F0", xy: null });
    expect(store.get().cubes[0]).toMatchObject({ state: "lifted", xy: [40, 60] });
    vi.advanceTimersByTime(store.get().settings.rules.backSec * 1000);
    expect(store.get().cubes[0]!.xy).toBeNull();
    p.conn.close();
    expect(store.get().pad.session).toBe("lost");
    expect(store.get().notices).toEqual([{ code: "padLost" }]);
    expect(store.get().cubes[1]).toMatchObject({ link: "up", xy: [150, 60] });
  });

  it("창 목록을 받고, 큐브에 묶으면 배치를 보낸다", async () => {
    const { store, api, pad, win } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", { cubes });
    await register(api, p, ["A2:F0", "A2:F1"]);

    const w = fakeConn((type) =>
      type === "listMonitors"
        ? [{ no: 1, primary: true, work: [0, 0, 1920, 1040] }]
        : type === "listWindows"
          ? [
              { hwnd: "11", exe: "code.exe", title: "a", minimized: false },
              { hwnd: "22", exe: "notepad.exe", title: "b", minimized: false },
            ]
          : [],
    );
    await win.attach(w.conn);
    expect(store.get().windows.map((x) => x.app)).toEqual(["VS Code", "메모장"]);
    expect(store.get().monitor).toEqual({ no: 1, count: 1 });

    store.change((s) =>
      bindWindow(
        s,
        s.cubes.find((c) => c.slot === 0)!,
        "11",
      ),
    );
    store.change((s) =>
      bindWindow(
        s,
        s.cubes.find((c) => c.slot === 1)!,
        "22",
      ),
    );
    // 두 큐브(x 40 · 150) → 왼쪽 · 오른쪽
    expect(store.get().layout.map((p) => p.window)).toEqual(["11", "22"]);
    const last = w.sent.filter((x) => x.type === "applyLayout").at(-1)!.payload as { items: { hwnd: string }[] };
    expect(last.items.map((i) => i.hwnd)).toEqual(["11", "22"]);

    // 맞바꿈
    store.change((s) =>
      bindWindow(
        s,
        s.cubes.find((c) => c.slot === 0)!,
        "22",
      ),
    );
    expect(store.get().cubes.map((c) => c.window)).toEqual(["22", "11"]);

    // 창이 닫히면 큐브가 빈다
    w.emit("windowClosed", { hwnd: "11" });
    expect(store.get().cubes[1]!.window).toBeNull();
    expect(store.get().layout.map((p) => p.window)).toEqual(["22"]);
  });

  describe("창 상태", () => {
    const monitors = [{ no: 1, primary: true, work: [0, 0, 1920, 1040] }];

    it("관리자 권한 창은 excluded로 들어온다", async () => {
      const { store, win } = setup();
      const w = fakeConn((t) =>
        t === "listMonitors"
          ? monitors
          : t !== "listWindows"
            ? []
            : [{ hwnd: "9", exe: "taskmgr.exe", title: "작업 관리자", minimized: false, elevated: true, top: false }],
      );
      await win.attach(w.conn);
      expect(store.get().windows.find((x) => x.id === "9")!.status).toBe("excluded");
    });

    it("배치 결과: 오류 5는 excluded, 그 밖의 실패는 noResponse, 둘 다 배치에서 빠진다. 모르는 창은 무시한다", async () => {
      const { store, api, pad, win } = setup();
      const p = fakeConn();
      pad.attach(p.conn);
      p.emit("sync", { cubes });
      await register(api, p, ["A2:F0", "A2:F1"]);
      const w = fakeConn((t) =>
        t === "listMonitors"
          ? monitors
          : t === "listWindows"
            ? [
                { hwnd: "1", exe: "code.exe", title: "a", minimized: false, elevated: false, top: false },
                { hwnd: "2", exe: "notepad.exe", title: "b", minimized: false, elevated: false, top: false },
              ]
            : [
                { hwnd: "1", ok: false, error: "Win32 오류 1400" },
                { hwnd: "2", ok: false, error: "관리자 권한 창" },
                { hwnd: "없는창", ok: false },
              ],
      );
      await win.attach(w.conn);
      const before = store.get().windows.length;
      store.change((s) =>
        bindWindow(
          s,
          s.cubes.find((c) => c.slot === 0)!,
          "1",
        ),
      );
      store.change((s) =>
        bindWindow(
          s,
          s.cubes.find((c) => c.slot === 1)!,
          "2",
        ),
      );
      await flush();
      expect(store.get().windows.find((x) => x.id === "1")!.status).toBe("noResponse");
      expect(store.get().windows.find((x) => x.id === "2")!.status).toBe("excluded");
      expect(store.get().layout.some((q) => q.window === "1" || q.window === "2")).toBe(false);
      expect(store.get().windows).toHaveLength(before);
    });

    it("항상 위 창은 top으로 들어온다", async () => {
      const { store, win } = setup();
      const w = fakeConn((t) =>
        t === "listMonitors"
          ? monitors
          : t !== "listWindows"
            ? []
            : [{ hwnd: "5", exe: "notepad.exe", title: "메모", minimized: false, elevated: false, top: true }],
      );
      await win.attach(w.conn);
      expect(store.get().windows.find((x) => x.id === "5")!.top).toBe(true);
    });

    it("앱 자신의 창은 목록에 들어오지 않는다", async () => {
      const { store, win } = setup();
      const w = fakeConn((t) =>
        t === "listMonitors"
          ? monitors
          : t !== "listWindows"
            ? []
            : [{ hwnd: "7", exe: "electron.exe", title: "x", minimized: false, elevated: false, top: false }],
      );
      await win.attach(w.conn);
      w.emit("windowOpened", {
        hwnd: "8",
        exe: "Electron.exe",
        title: "y",
        minimized: false,
        elevated: false,
        top: false,
      });
      expect(store.get().windows.some((x) => x.id === "7" || x.id === "8")).toBe(false);
    });
  });

  it("돌리기(turn)를 받아도 던지지 않고, 고를 창이 없으면 알림만 더해진다", async () => {
    const { store, api, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", { cubes });
    await register(api, p, ["A2:F0"]);
    const before = store.get();
    p.emit("turn", { id: "A2:F0", dir: "cw" });
    await flush();
    expect(store.get().notice).toMatchObject({ slot: 0, kind: "noWindows" });
    expect({ ...store.get(), notice: null }).toEqual(before);
  });

  it("배치: 패드 밖 · 최소화된 창은 빠진다", () => {
    const s = createStore().get();
    s.cubes = [
      {
        slot: 0,
        name: "A",
        mac4: "1",
        link: "up",
        battPct: 1,
        battLevel: "ok",
        state: "run",
        mode: "window",
        xy: [40, 60],
        window: "a",
        icon: "",
        docked: false,
        charging: false,
        settings: [],
        current: 0,
      },
      {
        slot: 1,
        name: "B",
        mac4: "2",
        link: "up",
        battPct: 1,
        battLevel: "ok",
        state: "run",
        mode: "window",
        xy: null,
        window: "b",
        icon: "",
        docked: false,
        charging: false,
        settings: [],
        current: 0,
      },
    ];
    s.windows = [
      { id: "a", app: "", title: "", owner: "A", status: "linked" },
      { id: "b", app: "", title: "", owner: "B", status: "linked" },
    ];
    expect(computeLayout(s)).toEqual([{ window: "a", rect: [0, 0, 1, 1] }]);
  });

  it("startPairing: 켜진 미등록 큐브를 빈 슬롯 수까지 센다. 0이면 시작하지 않는다", async () => {
    const { store, api, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", { cubes: [...cubes, { id: "A2:F9", xy: null, link: "down", battPct: null }] });
    await expect(api.startPairing()).resolves.toBe(2); // 꺼진 A2:F9는 세지 않는다
    expect(store.get().pairing).toEqual({ total: 2, done: [] });

    // 빈 슬롯이 하나뿐이면 1
    store.change((s) => {
      for (const slot of [0, 1, 2, 3, 4] as const)
        s.cubes.push({
          slot,
          name: "ABCDE"[slot]!,
          mac4: `x${slot}`,
          link: "down",
          battPct: null,
          battLevel: "ok",
          state: "idle",
          mode: "window",
          xy: null,
          window: null,
          icon: "heart",
          docked: false,
          charging: false,
          settings: [],
          current: 0,
        });
    });
    await expect(api.startPairing()).resolves.toBe(1);

    p.emit("sync", { cubes: [] });
    await expect(api.startPairing()).resolves.toBe(0);
    expect(store.get().pairing).toBeNull();
  });

  it("확인점 안에 올린 켜진 큐브만 등록하고, 이미 올려 둔 큐브는 시작하자마자 등록한다", async () => {
    const { store, api, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    const [cx, cy] = PAD_CHECK.xy;
    p.emit("sync", {
      cubes: [{ ...cubes[0]!, xy: [cx, cy] }, cubes[1]!, { id: "A2:F9", xy: [cx, cy], link: "down", battPct: null }],
    });
    await api.startPairing();
    expect(store.get().cubes.map((c) => [c.name, c.mac4])).toEqual([["A", "A2:F0"]]);
    expect(store.get().cubes[0]).toMatchObject({ docked: false, charging: false });
    expect(store.get().pairing).toEqual({ total: 2, done: [0] });

    p.emit("cube", { id: "A2:F1", xy: [cx + PAD_CHECK.r + 5, cy] }); // 확인점 밖
    expect(store.get().cubes).toHaveLength(1);
    p.emit("cube", { id: "A2:F1", xy: [cx + PAD_CHECK.r - 5, cy] });
    expect(store.get().cubes.map((c) => [c.name, c.mac4, c.battLevel])).toEqual([
      ["A", "A2:F0", "ok"],
      ["B", "A2:F1", "low30"],
    ]);
    expect(store.get().pairing).toEqual({ total: 2, done: [0, 1] });
  });

  it("등록된 큐브를 다시 올려도 무시하고, 다 채운 뒤에는 더 등록하지 않는다", async () => {
    const { store, api, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", { cubes: [cubes[0]!] });
    await api.startPairing();
    p.emit("cube", { id: "A2:F0", xy: PAD_CHECK.xy });
    p.emit("cube", { id: "A2:F0", xy: null });
    p.emit("cube", { id: "A2:F0", xy: PAD_CHECK.xy });
    expect(store.get().cubes).toHaveLength(1);

    p.emit("cube", { id: "A2:F7", xy: PAD_CHECK.xy }); // 새로 켜진 큐브
    expect(store.get().cubes).toHaveLength(1);
    expect(store.get().pairing).toEqual({ total: 1, done: [0] });
  });

  it("stopPairing · 패드 끊김이면 pairing이 없어지고 등록한 큐브는 남는다", async () => {
    const { store, api, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", { cubes });
    await api.startPairing();
    p.emit("cube", { id: "A2:F0", xy: PAD_CHECK.xy });
    await api.stopPairing();
    expect(store.get().pairing).toBeNull();
    expect(store.get().cubes).toHaveLength(1);

    await api.startPairing();
    p.conn.close();
    expect(store.get().pairing).toBeNull();
  });
});
