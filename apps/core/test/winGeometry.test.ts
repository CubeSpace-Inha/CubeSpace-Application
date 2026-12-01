import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WinInfo } from "@cubespace/protocol";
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
    const { win } = setup();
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
