// @vitest-environment node
import type { DeviceStatus } from "../src/main/deviceStatus";
import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";

vi.mock("../src/main/macCamera", () => ({ readMacCameras: vi.fn(async () => ({})) }));
const display = { workArea: { x: 0, y: 0, width: 1280, height: 720 } };
const screen = Object.assign(new EventEmitter(), {
  getCursorScreenPoint: vi.fn(() => ({ x: 10, y: 600 })),
  getPrimaryDisplay: () => display,
  getDisplayMatching: () => ({
    id: 1,
    bounds: { x: -1920, y: 0, width: 1920, height: 1080 },
    workArea: { x: -1920, y: 0, width: 1920, height: 1080 },
  }),
  screenToDipRect: (_: unknown, r: unknown) => r,
});
const contents = Object.assign(new EventEmitter(), { send: vi.fn(), ipc: new EventEmitter() });
const ignore = vi.fn(),
  show = vi.fn(),
  bounds = vi.fn(),
  destroy = vi.fn(),
  options = vi.fn();
vi.mock("electron", () => ({
  screen,
  BrowserWindow: class {
    constructor(opts: unknown) {
      options(opts);
    }
    webContents = contents;
    setIgnoreMouseEvents = ignore;
    showInactive = show;
    setBounds = bounds;
    destroy = destroy;
  },
}));
const { createStatusWindow } = await import("../src/main/statusWindow");

it("준비될 때 최신 상태로 한 번만 나타나고, 대상 화면과 연결이 바뀌어도 초점을 가져오지 않는다", () => {
  const widget = createStatusWindow(vi.fn());
  expect(options).toHaveBeenCalledWith(
    expect.objectContaining({
      focusable: false,
      skipTaskbar: true,
      show: false,
      alwaysOnTop: true,
      roundedCorners: process.platform !== "darwin",
    }),
  );
  expect(bounds.mock.lastCall![0]).toMatchObject({ width: 144, height: 30, y: process.platform === "darwin" ? 0 : 14 });
  expect(ignore).not.toHaveBeenCalledWith(true);
  const connected: DeviceStatus = {
    title: "패드 연결",
    subtitle: "큐브 1/1대 연결",
    state: "up",
    cubes: [{ slot: 0, name: "A", kind: "ok", text: "패드 위", pct: 78, linked: true }],
  };
  const offline: typeof connected = { title: "서비스 연결 끊김", subtitle: "", state: "down", cubes: [] };
  widget.update(connected, [-1920, 0, 1920, 1080]);
  contents.emit("did-finish-load");
  expect(contents.send).toHaveBeenLastCalledWith("device:status", connected, false, 0);
  expect(bounds.mock.lastCall![0].x).toBeLessThan(0);
  widget.update(connected, [-1920, 0, 1920, 1080]);
  expect(contents.send.mock.calls.filter(([channel]) => channel === "device:status")).toHaveLength(1);
  const closed = bounds.mock.lastCall![0];
  contents.ipc.emit("device:toggle");
  const opened = bounds.mock.lastCall![0];
  expect(opened.x + opened.width / 2).toBe(closed.x + closed.width / 2);
  expect(opened).toMatchObject({ width: 256, y: closed.y });
  expect(contents.send).toHaveBeenLastCalledWith("device:status", connected, true, 1);
  widget.update(offline, [-1920, 0, 1920, 1080]);
  expect(contents.send).toHaveBeenLastCalledWith("device:status", offline, true, 1);
  contents.ipc.emit("device:toggle");
  expect(bounds.mock.lastCall![0].width).toBeGreaterThan(closed.width);
  contents.ipc.emit("device:toggle");
  contents.ipc.emit("device:compact", {}, 2);
  expect(bounds.mock.lastCall![0].width).toBeGreaterThan(closed.width);
  contents.ipc.emit("device:toggle");
  contents.ipc.emit("device:compact", {}, 2);
  expect(bounds.mock.lastCall![0].width).toBeGreaterThan(closed.width);
  contents.ipc.emit("device:compact", {}, 4);
  expect(bounds.mock.lastCall![0]).toEqual(closed);
  expect(show).toHaveBeenCalledTimes(1);
  widget.destroy();
  expect(destroy).toHaveBeenCalledOnce();
  expect(screen.listenerCount("display-metrics-changed")).toBe(0);
});

it("포인터가 섬 근처에 오면 펼치고 떠나면 접는다", () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  const widget = createStatusWindow(vi.fn());
  try {
    contents.emit("did-finish-load");
    const closed = bounds.mock.lastCall![0];
    screen.getCursorScreenPoint.mockReturnValue({ x: closed.x - 7, y: closed.y + 10 });
    vi.advanceTimersByTime(300);
    expect(contents.send.mock.lastCall?.[2]).toBe(true);
    screen.getCursorScreenPoint.mockReturnValue({ x: 50, y: 450 });
    vi.advanceTimersByTime(600);
    expect(contents.send.mock.lastCall?.[2]).toBe(false);
    contents.ipc.emit("device:compact", {}, contents.send.mock.lastCall?.[3]);
    expect(bounds.mock.lastCall![0]).toEqual(closed);
  } finally {
    widget.destroy();
    vi.useRealTimers();
  }
});

it("Mac 카메라 경계의 중앙과 아랫변에 붙는다", async () => {
  vi.stubGlobal("process", { ...process, platform: "darwin" });
  const { readMacCameras } = await import("../src/main/macCamera");
  vi.mocked(readMacCameras).mockResolvedValueOnce({ 1: { center: 960, width: 185, bottom: 32 } });
  const widget = createStatusWindow(vi.fn());
  try {
    await vi.waitFor(() => expect(bounds.mock.lastCall![0]).toMatchObject({ x: -1052, y: 32, width: 185 }));
  } finally {
    widget.destroy();
    vi.unstubAllGlobals();
  }
});
