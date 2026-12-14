import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WIN_ERR_ACCESS, WIN_ERR_NOID, type WinInfo } from "@cubespace/protocol";
import { appOf } from "../src/apps";
import { seedDev } from "../src/seed";
import { createStore } from "../src/store";
import { createWinLink } from "../src/winLink";
import { fakeConn } from "./fakeConn";
import { setup } from "./rig";

const info = (hwnd: string, more: Partial<WinInfo> = {}): WinInfo => ({
  hwnd,
  exe: "com.apple.textedit",
  app: "텍스트 편집기",
  title: hwnd,
  minimized: false,
  elevated: false,
  top: false,
  rect: [0, 0, 1, 1],
  z: 0,
  ...more,
});
const MON = [{ no: 1, primary: true, work: [0, 0, 1440, 900] }];
const driver = (list: () => WinInfo[]) =>
  fakeConn((type) => (type === "listMonitors" ? MON : type === "listWindows" ? list() : null));
const failing = (msg: string) =>
  fakeConn((type) => {
    if (type === "listMonitors") return MON;
    throw new Error(msg);
  });

describe("appOf", () => {
  it("번들 id 이름표 → app → .exe 뗀 이름 순이다", () => {
    expect(appOf("com.tinyspeck.slackmacgap")).toBe("Slack");
    expect(appOf("com.apple.textedit", "텍스트 편집기")).toBe("텍스트 편집기");
    expect(appOf("notepad.exe")).toBe("메모장");
    expect(appOf("foo.exe")).toBe("foo");
  });

  it("app이 빈 글이면 다음 값으로 넘어간다", () => {
    expect(appOf("com.example.x", "")).toBe("com.example.x");
  });
});

describe("winIssue", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("권한 없음 오류면 access, 다음 연결이 성공하면 null이고 창 목록이 찬다", async () => {
    const { store, win } = setup();
    await win.attach(failing(WIN_ERR_ACCESS).conn);
    expect(store.get().winIssue).toBe("access");
    await win.attach(driver(() => [info("42")]).conn);
    expect(store.get().winIssue).toBeNull();
    expect(store.get().windows.map((w) => w.id)).toEqual(["42"]);
  });

  it("창 번호 오류면 unsupported", async () => {
    const { store, win } = setup();
    await win.attach(failing(WIN_ERR_NOID).conn);
    expect(store.get().winIssue).toBe("unsupported");
  });

  it("다른 오류 글은 표지를 건드리지 않는다", async () => {
    const { store, win } = setup();
    await win.attach(failing(WIN_ERR_ACCESS).conn);
    await win.attach(failing("엉뚱한 오류").conn);
    expect(store.get().winIssue).toBe("access");
  });

  it("도는 중 주기 읽기가 권한 오류로 실패하기 시작하면 access가 된다", async () => {
    const { store, win } = setup();
    let fail = false;
    const w = fakeConn((type) => {
      if (type === "listMonitors") return MON;
      if (fail) throw new Error(WIN_ERR_ACCESS);
      return [info("42")];
    });
    await win.attach(w.conn);
    expect(store.get().winIssue).toBeNull();
    fail = true;
    await vi.advanceTimersByTimeAsync(250);
    expect(store.get().winIssue).toBe("access");
  });
});

describe("읽기 주기 문턱", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const polls = (w: ReturnType<typeof fakeConn>) => w.sent.filter((x) => x.type === "listWindows").length;
  const run = async (slowMs: number, took: number) => {
    const win = createWinLink(createStore(), undefined, { slowMs });
    const w = fakeConn((type) => {
      if (type === "listWindows") vi.advanceTimersByTime(took);
      return type === "listWindows" ? [info("w1")] : type === "listMonitors" ? MON : [];
    });
    await win.attach(w.conn);
    await vi.advanceTimersByTimeAsync(0); // 붙을 때 읽기 · 첫 배치 답 직후 읽기(#44)까지 끝낸 뒤부터 센다
    const n = polls(w);
    await vi.advanceTimersByTimeAsync(600);
    return polls(w) - n; // 600 ms 동안 읽은 횟수: 250 ms 주기면 2, 늘어난 500 ms 주기면 1
  };

  it("slowMs 2에서 5 ms 읽기는 주기를 늘린다", async () => expect(await run(2, 5)).toBe(1));
  it("slowMs 20에서 5 ms 읽기는 늘리지 않는다", async () => expect(await run(20, 5)).toBe(2));
  it("slowMs 20에서 25 ms 읽기는 늘린다", async () => expect(await run(20, 25)).toBe(1));
});

describe("다시 붙기와 자기 창", () => {
  it("같은 번호가 같은 앱으로 오면 맡은 창이 남고, 다른 앱이면 풀린다", async () => {
    const { store, win } = setup();
    seedDev(store);
    await win.attach(driver(() => [info("42")]).conn);
    store.change((s) => void (s.cubes[0]!.window = "42"));
    await win.attach(driver(() => [info("42")]).conn);
    expect(store.get().cubes[0]!.window).toBe("42");
    await win.attach(driver(() => [info("42", { exe: "com.apple.finder", app: "Finder" })]).conn);
    expect(store.get().cubes[0]!.window).toBeNull();
  });

  it("exe가 com.github.Electron인 창은 목록에 안 들어간다", async () => {
    const { store, win } = setup();
    await win.attach(driver(() => [info("1", { exe: "com.github.Electron" }), info("2")]).conn);
    expect(store.get().windows.map((w) => w.id)).toEqual(["2"]);
  });
});

describe("알림(#87)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const apps = (...a: [string, number][]) => ({ apps: a.map(([exe, badge]) => ({ exe, badge })) });

  it("attention의 배지 앱은 until 없는 알림이다. 이미 있던 배지는 새 알림이 아니다", async () => {
    const { win } = setup();
    const w = driver(() => []);
    await win.attach(w.conn);
    w.emit("attention", apps(["com.a", 2]));
    expect(win.alerts()).toEqual([{ exe: "com.a", until: null }]);
  });

  it("배지 개수가 늘면 6초 알림이 켜지고 6초 뒤 배지만 남는다", async () => {
    const { win } = setup();
    const w = driver(() => []);
    await win.attach(w.conn);
    w.emit("attention", apps(["com.a", 1]));
    w.emit("attention", apps(["com.a", 2]));
    expect(win.alerts()).toEqual([{ exe: "com.a", until: Date.now() + 6000 }]);
    vi.setSystemTime(Date.now() + 6001);
    expect(win.alerts()).toEqual([{ exe: "com.a", until: null }]);
    w.emit("attention", apps());
    expect(win.alerts()).toEqual([]);
  });

  it("banner는 6초 알림이고 알림이 바뀔 때 onAlert를 부른다", async () => {
    const { win } = setup();
    const w = driver(() => []);
    const seen = vi.fn();
    win.onAlert(seen);
    await win.attach(w.conn);
    w.emit("banner", { exe: "com.b" });
    expect(win.alerts()).toEqual([{ exe: "com.b", until: Date.now() + 6000 }]);
    expect(seen).toHaveBeenCalled();
  });

  it("새로 붙으면 옛 알림을 비운다", async () => {
    const { win } = setup();
    const w = driver(() => []);
    await win.attach(w.conn);
    w.emit("banner", { exe: "com.b" });
    await win.attach(driver(() => []).conn);
    expect(win.alerts()).toEqual([]);
  });
});
