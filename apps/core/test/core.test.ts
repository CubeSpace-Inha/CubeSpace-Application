import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LETTER_ROWS, PAD_CHECK, type PadCube } from "@cubespace/protocol";
import { bindWindow } from "../src/bind";
import { seedDev } from "../src/seed";
import { computeLayout, createStore, emptySnapshot, relayout } from "../src/store";
import { fakeConn } from "./fakeConn";
import { A, B, rig, setup } from "./rig";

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
      blockedSkills: [],
      webTools: false,
      autoStart: true,
      tray: true,
      usageLog: false,
      padLed: 20,
      cubeLed: 38,
      workDir: "",
      firmwareDir: "",
      gameLevel: 1,
      gameBest: {},
    });
    expect(s.skills).toEqual([]);
    expect(s.account).toEqual({ state: "off", plan: null });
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

    // 큐브를 빼면 기다리지 않고 바로 패드 밖이고 들림 상태는 거치지 않는다.
    // 패드가 끊기면 lost: 판정을 멈추고 큐브는 그대로 둔다
    p.emit("cube", { id: "A2:F0", xy: null });
    expect(store.get().cubes[0]).toMatchObject({ state: "idle", xy: null });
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
              { hwnd: "11", exe: "code.exe", title: "a", minimized: false, rect: [0, 0, 1, 1], z: 0 },
              { hwnd: "22", exe: "notepad.exe", title: "b", minimized: false, rect: [0, 0, 1, 1], z: 1 },
            ]
          : [],
    );
    await win.attach(w.conn);
    expect(store.get().windows.map((x) => x.app)).toEqual(["VS Code", "메모장"]);
    expect(store.get().monitor).toEqual({ no: 1, count: 1, work: [0, 0, 1920, 1040] });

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
    await flush(); // 배치 요청은 한 번에 하나라 둘째 배치는 첫 답 뒤에 나간다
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
            : [
                {
                  hwnd: "9",
                  exe: "taskmgr.exe",
                  title: "작업 관리자",
                  minimized: false,
                  elevated: true,
                  top: false,
                  rect: [0, 0, 1, 1],
                  z: 0,
                },
              ],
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
                {
                  hwnd: "1",
                  exe: "code.exe",
                  title: "a",
                  minimized: false,
                  elevated: false,
                  top: false,
                  rect: [0, 0, 1, 1],
                  z: 0,
                },
                {
                  hwnd: "2",
                  exe: "notepad.exe",
                  title: "b",
                  minimized: false,
                  elevated: false,
                  top: false,
                  rect: [0, 0, 1, 1],
                  z: 0,
                },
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
            : [
                {
                  hwnd: "5",
                  exe: "notepad.exe",
                  title: "메모",
                  minimized: false,
                  elevated: false,
                  top: true,
                  rect: [0, 0, 1, 1],
                  z: 0,
                },
              ],
      );
      await win.attach(w.conn);
      expect(store.get().windows.find((x) => x.id === "5")!.top).toBe(true);
    });

    it.each(["Electron.exe", "CubeSpace.exe", "org.cubespace.desktop"])(
      "%s 창은 목록과 열림 알림에서 제외한다",
      async (exe) => {
        const { store, win } = setup();
        const w = fakeConn((t) =>
          t === "listMonitors"
            ? monitors
            : t !== "listWindows"
              ? []
              : [
                  {
                    hwnd: "7",
                    exe,
                    title: "x",
                    minimized: false,
                    elevated: false,
                    top: false,
                    rect: [0, 0, 1, 1],
                    z: 0,
                  },
                ],
        );
        await win.attach(w.conn);
        w.emit("windowOpened", {
          hwnd: "8",
          exe,
          title: "y",
          minimized: false,
          elevated: false,
          top: false,
          rect: [0, 0, 1, 1],
          z: 0,
        });
        expect(store.get().windows.some((x) => x.id === "7" || x.id === "8")).toBe(false);
      },
    );
  });

  it("돌리기(dial)를 받아도 던지지 않고, 고를 창이 없으면 알림만 더해진다", async () => {
    const { store, api, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", { cubes });
    await register(api, p, ["A2:F0"]);
    const before = store.get();
    p.emit("dial", { id: "A2:F0", level: 1 });
    await flush();
    expect(store.get().notice).toMatchObject({ slot: 0, kind: "noWindows" });
    expect({ ...store.get(), notice: null }).toEqual(before);
  });

  it("세 번 두드림(tap3)은 받기만 하고 아무것도 바꾸지 않는다", async () => {
    const { store, api, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", { cubes });
    await register(api, p, ["A2:F0"]);
    const before = store.get();
    p.emit("tap3", { id: "A2:F0" });
    await flush();
    expect(store.get()).toEqual(before);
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
        effort: 1,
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
        effort: 1,
      },
    ];
    s.windows = [
      { id: "a", app: "", title: "", owner: "A", status: "linked" },
      { id: "b", app: "", title: "", owner: "B", status: "linked" },
    ];
    expect(computeLayout(s)).toEqual([{ window: "a", rect: [0, 0, 1, 1] }]);
  });

  it("화면 없이 중앙에 놓은 새 큐브를 등록하고 LED로 알리며 해제 뒤에는 다시 놓기를 기다린다", async () => {
    const { store, api, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("hello", { fw: "test", padId: "usb" });
    const near = { ...cubes[0]!, xy: PAD_CHECK.xy };
    p.emit("cube", { id: near.id, xy: near.xy });
    expect(store.get().cubes).toHaveLength(0);
    p.emit("sync", { cubes: [near] });
    expect(store.get().cubes.map((c) => c.mac4)).toEqual([near.id]);
    expect(p.sent.filter((e) => e.type === "find")).toEqual([
      { type: "find", payload: { cubeId: near.id, glyph: LETTER_ROWS.A } },
    ]);
    await api.unregisterCube(0);
    p.emit("sync", { cubes: [near] });
    expect(store.get().cubes).toHaveLength(0);
    p.emit("cube", { id: near.id, xy: null });
    p.emit("cube", { id: near.id, xy: near.xy });
    expect(store.get().cubes).toHaveLength(1);
    p.conn.close();
    const again = fakeConn();
    pad.attach(again.conn);
    again.emit("hello", { fw: "test", padId: "usb" });
    again.emit("sync", { cubes: [near] });
    expect(store.get().cubes.map((c) => [c.slot, c.mac4])).toEqual([[0, near.id]]);
    expect(again.sent.some((e) => e.type === "find")).toBe(false);
  });

  it("중앙에 미등록 큐브가 겹쳐 있으면 하나만 남은 뒤 등록한다", () => {
    const { store, pad } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("hello", { fw: "test", padId: "usb" });
    p.emit("sync", { cubes: cubes.map((c) => ({ ...c, xy: PAD_CHECK.xy })) });
    expect(store.get().cubes).toHaveLength(0);
    p.emit("cube", { id: cubes[1]!.id, xy: null });
    expect(store.get().cubes.map((c) => c.mac4)).toEqual([cubes[0]!.id]);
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
          effort: 1,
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

// 큐브 A(슬롯 0)는 패드 위에서 창 w1을, B(슬롯 1)는 w2를 맡는다. F(슬롯 5)는 무선이 끊겨 있다(rig)
describe("모드별 기억과 큐브 찾기", () => {
  let r: Awaited<ReturnType<typeof rig>>;
  beforeEach(async () => {
    vi.useFakeTimers();
    r = await rig();
  });
  afterEach(() => vi.useRealTimers());

  const win = (id: string) => r.store.get().windows.find((w) => w.id === id)!;
  const cmds = () => r.win.sent("command").map((c) => [c.hwnd, c.cmd]);
  const placed = (id: string) => r.store.get().layout.some((p) => p.window === id);

  it("AI 모드 큐브의 창은 배치에 들지 않는다", () => {
    expect(placed("w1")).toBe(true);
    r.store.change((s) => {
      s.cubes[0]!.mode = "ai";
      relayout(s); // 모드 전환은 배치 계기
    });
    expect(win("w1").status).toBe("linked");
    expect(placed("w1")).toBe(false);
  });

  it("창에서 AI로 바꾸면 맡은 창을 최소화하고 묶임은 남긴다", async () => {
    await r.api.setMode(0, "ai");
    expect(win("w1")).toMatchObject({ status: "minimized", owner: "A" });
    expect(cmds()).toEqual([["w1", "minOnly"]]);
    expect(r.cube(A).window).toBe("w1");
  });

  it("AI에서 창으로 바꾸면 기억한 창이 배치로 돌아온다", async () => {
    await r.api.setMode(0, "ai");
    await r.api.setMode(0, "window");
    expect(win("w1").status).toBe("linked");
    expect(placed("w1")).toBe(true);
    expect(cmds()).toEqual([["w1", "minOnly"]]);
  });

  it("패드 밖 큐브는 창으로 바꿔도 창이 올라오지 않는다", async () => {
    await r.api.setMode(0, "ai");
    r.pad.send("cube", { id: A, xy: null });
    await r.api.setMode(0, "window");
    expect(win("w1").status).toBe("minimized");
    expect(placed("w1")).toBe(false);
  });

  it("같은 모드로 다시 정하면 창과 고르기 목록을 건드리지 않는다", async () => {
    r.pad.send("dial", { id: A, level: 1 });
    await r.api.setMode(0, "window");
    expect(r.store.get().picker?.slot).toBe(0);
    expect(cmds()).toEqual([]);
  });

  it("닫기 규칙에서 창 → AI → 빼기 → 다시 놓기 → 창이어도 닫지 않고 창이 배치로 돌아온다", async () => {
    await r.api.setRules({ lift: "close" });
    await r.api.setMode(0, "ai");
    r.pad.send("cube", { id: A, xy: null });
    r.pad.send("cube", { id: A, xy: [40, 60] });
    expect(win("w1").status).toBe("minimized"); // AI 모드 큐브는 다시 놓아도 창을 올리지 않는다
    await r.api.setMode(0, "window");
    expect(cmds()).toEqual([["w1", "minOnly"]]);
    expect(win("w1").status).toBe("linked");
    expect(placed("w1")).toBe(true);
  });

  it("고르는 중에 모드를 바꾸면 목록이 닫히고 고르던 창으로 바뀌지 않는다", async () => {
    r.pad.send("dial", { id: A, level: 1 });
    vi.advanceTimersByTime(1000); // w3
    await r.api.setMode(0, "ai");
    expect(r.store.get().picker).toBeNull();
    r.pad.send("dial", { id: A, level: 0 });
    expect(r.cube(A).window).toBe("w1");
  });

  it("프리셋을 고르는 중에 창 모드로 바꾸면 목록이 닫히고 current가 그대로다", async () => {
    r.store.change((s) => {
      Object.assign(s.cubes[0]!, {
        mode: "ai",
        settings: [
          { usage: "u1", stage: "all" },
          { usage: "u2", stage: "all" },
        ],
        current: 0,
      });
    });
    r.pad.send("dial", { id: A, level: 1 });
    vi.advanceTimersByTime(1000);
    expect(r.store.get().picker).toMatchObject({ slot: 0, kind: "usage", index: 1 });
    await r.api.setMode(0, "window");
    expect(r.store.get().picker).toBeNull();
    r.pad.send("dial", { id: A, level: 0 });
    expect(r.cube(A).current).toBe(0);
  });

  it("다른 큐브가 고르는 중이면 모드를 바꿔도 그 목록은 남는다", async () => {
    r.pad.send("dial", { id: B, level: 1 });
    await r.api.setMode(0, "ai");
    expect(r.store.get().picker?.slot).toBe(1);
  });

  it("같은 큐브 목록을 다시 받으면 옮겨 둔 분할선·맡은 창·열린 고르기를 유지한다", async () => {
    r.pad.send("cube", { id: A, xy: [90, 60] });
    r.pad.send("dial", { id: A, level: 1 });
    const before = r.store.get();
    expect(before.layout[0]?.rect).toEqual([0, 0, 0.5375, 1]);
    expect(before.picker?.slot).toBe(0);
    const count = r.win.sent("applyLayout").length;
    await r.api.rescanDevices();
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [90, 60], link: "up", battPct: 80 },
        { id: B, xy: [150, 60], link: "up", battPct: 80 },
        { id: "A2:F2", xy: null, link: "up", battPct: 80 },
        { id: "A2:F3", xy: [100, 100], link: "down", battPct: null },
      ],
    });
    const after = r.store.get();
    expect(after.layout).toEqual(before.layout);
    expect(after.split).toEqual(before.split);
    expect(after.windows).toEqual(before.windows);
    expect(after.picker).toEqual(before.picker);
    expect(r.win.sent("applyLayout")).toHaveLength(count);
  });

  it("큐브 찾기는 패드에 find를 보낸다(등록된 큐브는 이름 글자 도안을 싣는다)", async () => {
    await r.api.findCube(0);
    expect(r.pad.sent("find")).toEqual([{ cubeId: A, glyph: LETTER_ROWS.A }]);
  });

  it("그 큐브의 무선이 끊겨 있으면 찾기를 거절하고 패드에 보내지 않는다", async () => {
    await expect(r.api.findCube(5)).rejects.toThrow("연결이 끊겨 있어 찾을 수 없어요");
    expect(r.pad.sent("find")).toEqual([]);
  });

  it("패드가 붙어 있지 않으면 찾기를 거절한다", async () => {
    r.pad.close();
    expect(r.cube(A).link).toBe("up"); // 큐브는 연결된 채로 보이지만 보낼 곳이 없다
    await expect(r.api.findCube(0)).rejects.toThrow("연결이 끊겨 있어 찾을 수 없어요");
    expect(r.pad.sent("find")).toEqual([]);
  });
});

describe("장치 재검색과 식별", () => {
  it("패드에 재검색을 한 번 보내고 연결이 끊기면 거절한다", async () => {
    const { api, pad } = setup();
    const p = fakeConn();
    await expect(api.rescanDevices()).rejects.toThrow();
    pad.attach(p.conn);
    p.emit("hello", { role: "pad", padId: "p1", fw: "1" });
    await api.rescanDevices();
    p.conn.close();
    await expect(api.rescanDevices()).rejects.toThrow();
    expect(p.sent.filter((m) => m.type === "rescan")).toEqual([{ type: "rescan", payload: {} }]);
  });

  it("연결된 미등록 ID만 한 번씩 내보내고 등록·해제와 끊김을 반영한다", async () => {
    const { api, pad, store } = setup();
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("hello", { role: "pad", padId: "p1", fw: "1" });
    p.emit("sync", {
      cubes: [
        ...cubes,
        cubes[1],
        { ...cubes[1], id: "꺼짐", link: "down" },
        { ...cubes[1], id: "잠듦", asleep: true },
        { ...cubes[1], id: "저전압", lowVolt: true },
      ],
    });
    expect(store.get().discovered).toEqual([A, B]);
    for (const id of ["잠듦", "저전압", "꺼짐"]) await expect(api.findDevice(id)).rejects.toThrow();
    await register(api, p, [A]);
    expect(store.get().discovered).toEqual([B]);
    await api.findDevice(A);
    await api.findDevice(B);
    await api.unregisterCube(0);
    expect(store.get().discovered).toEqual([A, B]);
    p.emit("sync", { cubes: [] });
    p.emit("cube", { id: B, xy: [5, 5] });
    expect(store.get().discovered).toEqual([]);
    for (const id of [A, B, "잠듦", "저전압", "꺼짐"]) await expect(api.findDevice(id)).rejects.toThrow();
    expect(p.sent.filter((m) => m.type === "find").map((m) => m.payload)).toEqual([
      { cubeId: A, glyph: LETTER_ROWS.A }, // 등록된 큐브 A
      { cubeId: B }, // 미등록
    ]);
  });

  it("교체한 패드의 늦은 sync·종료가 현재 목록이나 찾기 대상을 바꾸지 않는다", async () => {
    const { api, store, pad } = setup();
    const old = fakeConn();
    const next = fakeConn();
    pad.attach(old.conn);
    old.emit("hello", { role: "pad", padId: "p1", fw: "1" });
    old.emit("sync", { cubes: [cubes[0]] });
    await register(api, old, [A]);
    pad.attach(next.conn);
    await expect(api.findCube(0)).rejects.toThrow();
    expect(store.get().discovered).toEqual([]);
    await expect(api.findDevice(A)).rejects.toThrow();
    next.emit("hello", { role: "pad", padId: "p2", fw: "2" });
    next.emit("sync", { cubes: [cubes[1]] });
    old.emit("sync", { cubes: [cubes[0]] });
    old.conn.close();
    expect(store.get().discovered).toEqual([B]);
    expect(store.get().pad.session).toBe("up");
    await expect(api.findDevice(A)).rejects.toThrow();
    await api.findDevice(B);
    expect(next.sent.filter((m) => m.type === "find")).toEqual([{ type: "find", payload: { cubeId: B } }]);
    next.conn.close();
    expect(store.get().discovered).toEqual([]);
    await expect(api.findDevice(B)).rejects.toThrow();
  });
});
