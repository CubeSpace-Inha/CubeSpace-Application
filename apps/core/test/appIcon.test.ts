import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WinInfo } from "@cubespace/protocol";
import { createStore } from "../src/store";
import { seedDev } from "../src/seed";
import { createWinLink } from "../src/winLink";
import { fakeConn } from "./fakeConn";

const info = (hwnd: string): WinInfo => ({
  hwnd,
  exe: "com.apple.textedit",
  app: "텍스트 편집기",
  title: hwnd,
  minimized: false,
  elevated: false,
  top: false,
  rect: [0, 0, 1, 1],
  z: 0,
});
const MON = [{ no: 1, primary: true, work: [0, 0, 1440, 900] }];
const DATA = "data:image/png;base64,QUJD";

// 창 목록과 appIcon 답을 바꿔 끼울 수 있는 드라이버
function rig(icon: () => unknown = () => "QUJD") {
  const state = { list: [info("w1"), info("w2")] };
  const mk = () =>
    fakeConn((type) =>
      type === "listMonitors" ? MON : type === "listWindows" ? state.list : type === "appIcon" ? icon() : null,
    );
  const store = createStore();
  seedDev(store);
  const win = createWinLink(store);
  const asks = (d: ReturnType<typeof fakeConn>) => d.sent.filter((x) => x.type === "appIcon");
  return { state, mk, win, asks };
}

describe("appIcon 기억", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("같은 창을 두 번 물으면 드라이버 요청은 한 번", async () => {
    const r = rig();
    const d = r.mk();
    await r.win.attach(d.conn);
    expect(await r.win.appIcon("w1")).toBe(DATA);
    expect(await r.win.appIcon("w1")).toBe(DATA);
    expect(r.asks(d)).toHaveLength(1);
  });

  it("동시에 물어도 요청은 한 번", async () => {
    const r = rig();
    const d = r.mk();
    await r.win.attach(d.conn);
    const out = await Promise.all([r.win.appIcon("w1"), r.win.appIcon("w1")]);
    expect(out).toEqual([DATA, DATA]);
    expect(r.asks(d)).toHaveLength(1);
  });

  it("창마다 따로 묻는다", async () => {
    const r = rig();
    const d = r.mk();
    await r.win.attach(d.conn);
    await r.win.appIcon("w1");
    await r.win.appIcon("w2");
    expect(r.asks(d).map((x) => x.payload)).toEqual([{ hwnd: "w1" }, { hwnd: "w2" }]);
  });

  it("드라이버 null은 기억한다", async () => {
    const r = rig(() => null);
    const d = r.mk();
    await r.win.attach(d.conn);
    expect(await r.win.appIcon("w1")).toBeNull();
    expect(await r.win.appIcon("w1")).toBeNull();
    expect(r.asks(d)).toHaveLength(1);
  });

  it("드라이버 오류는 null", async () => {
    const r = rig(() => {
      throw new Error("실패");
    });
    const d = r.mk();
    await r.win.attach(d.conn);
    expect(await r.win.appIcon("w1")).toBeNull();
    expect(await r.win.appIcon("w1")).toBeNull();
    expect(r.asks(d)).toHaveLength(1);
  });

  it("창이 사라지면 기억을 지운다", async () => {
    const r = rig();
    const d = r.mk();
    await r.win.attach(d.conn);
    await r.win.appIcon("w1");
    r.state.list = [info("w2")];
    await vi.advanceTimersByTimeAsync(250);
    r.state.list = [info("w1"), info("w2")];
    await vi.advanceTimersByTimeAsync(250);
    await r.win.appIcon("w1");
    expect(r.asks(d)).toHaveLength(2);
  });

  it("없는 창 id는 묻지 않고 null", async () => {
    const r = rig();
    const d = r.mk();
    await r.win.attach(d.conn);
    expect(await r.win.appIcon("zz")).toBeNull();
    expect(r.asks(d)).toHaveLength(0);
  });

  it("연결 전 null은 기억하지 않는다", async () => {
    const r = rig();
    const d = r.mk();
    expect(await r.win.appIcon("w1")).toBeNull();
    await r.win.attach(d.conn);
    expect(await r.win.appIcon("w1")).toBe(DATA);
    expect(r.asks(d)).toHaveLength(1);
  });

  it("다시 붙으면 기억을 비운다", async () => {
    const r = rig(() => null);
    const d1 = r.mk();
    await r.win.attach(d1.conn);
    await r.win.appIcon("w1");
    const d2 = r.mk();
    await r.win.attach(d2.conn);
    await r.win.appIcon("w1");
    expect(r.asks(d1)).toHaveLength(1);
    expect(r.asks(d2)).toHaveLength(1);
  });

  it("windowClosed면 바로 지운다", async () => {
    const r = rig();
    const d = r.mk();
    await r.win.attach(d.conn);
    await r.win.appIcon("w1");
    d.emit("windowClosed", { hwnd: "w1" });
    d.emit("windowOpened", info("w1"));
    await r.win.appIcon("w1");
    expect(r.asks(d)).toHaveLength(2);
  });

  it("묻는 사이 창이 닫히면 늦은 답을 기억에 되살리지 않는다", async () => {
    let release!: (v: string) => void;
    const r = rig(() => new Promise<string>((res) => (release = res)));
    const d = r.mk();
    await r.win.attach(d.conn);
    const p = r.win.appIcon("w1");
    d.emit("windowClosed", { hwnd: "w1" });
    release("QUJD");
    await p;
    d.emit("windowOpened", info("w1"));
    void r.win.appIcon("w1");
    expect(r.asks(d)).toHaveLength(2);
  });

  it("목록에서 빠진 창은 묻지 않고 기억하지 않아 다시 나타나면 새로 묻는다", async () => {
    let n = 0;
    const r = rig(() => (n++ === 0 ? "QUJD" : "REVG"));
    const d = r.mk();
    await r.win.attach(d.conn);
    expect(await r.win.appIcon("w1")).toBe(DATA);
    r.state.list = [info("w2")];
    await vi.advanceTimersByTimeAsync(250);
    expect(await r.win.appIcon("w1")).toBeNull();
    expect(r.asks(d)).toHaveLength(1);
    r.state.list = [info("w1"), info("w2")];
    await vi.advanceTimersByTimeAsync(250);
    expect(await r.win.appIcon("w1")).toBe("data:image/png;base64,REVG");
    expect(r.asks(d)).toHaveLength(2);
  });
});
