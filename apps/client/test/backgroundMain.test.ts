// @vitest-environment node
import { EventEmitter } from "node:events";
import { expect, test, vi } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";

const app = Object.assign(new EventEmitter(), {
  isPackaged: true,
  whenReady: () => Promise.resolve(),
  getAppPath: () => "/app",
  getPath: () => "/data",
  requestSingleInstanceLock: () => true,
  getLoginItemSettings: () => ({ openAtLogin: false }),
  setLoginItemSettings: vi.fn(),
  quit: vi.fn(),
});
let mainWindows = 0;
const shutdown = vi.fn(() => Promise.resolve());
const downs: (() => void)[] = [];
const widget = { update: vi.fn(), destroy: vi.fn() };
const aiUpdate = vi.fn();
const snapshots: ((s: typeof OK) => void)[] = [];
vi.mock("electron", () => ({
  app,
  nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
  Menu: { setApplicationMenu() {}, buildFromTemplate: () => [] },
  Tray: class extends EventEmitter {
    setContextMenu() {}
    setToolTip() {}
    setTitle() {}
    destroy() {}
  },
  BrowserWindow: class extends EventEmitter {
    constructor() {
      super();
      mainWindows++;
    }
    webContents = { setWindowOpenHandler() {} };
    loadFile() {}
    isMinimized() {
      return false;
    }
    isDestroyed() {
      return false;
    }
    show() {}
    focus() {}
  },
  screen: { getPrimaryDisplay: () => ({ workArea: { width: 1024, height: 768 } }) },
  ipcMain: { handle() {} },
}));
vi.mock("../src/main/coreClient", () => ({
  createCoreClient: () => ({
    onSnapshot: (fn: (s: typeof OK) => void) => snapshots.push(fn),
    onDown: (fn: () => void) => downs.push(fn),
    shutdown,
  }),
}));
vi.mock("../src/main/statusWindow", () => ({ createStatusWindow: () => widget }));
vi.mock("../src/main/ipc", () => ({ relay() {} }));
vi.mock("../src/main/shell", () => ({ registerShell() {} }));
vi.mock("../src/main/pickerWindow", () => ({ createPickerWindow: () => ({ update() {}, destroy() {} }) }));
vi.mock("../src/main/aiWindows", () => ({ createAiWindows: () => ({ update: aiUpdate, clear() {} }) }));

test.each(["win32", "darwin"])(
  "%s 설치 실행과 장치 재연결은 상세 창을 열지 않고, 직접 재실행하면 한 창만 연다",
  async (platform) => {
    vi.resetModules();
    vi.clearAllMocks();
    snapshots.length = 0;
    downs.length = 0;
    mainWindows = 0;
    app.removeAllListeners();
    vi.stubGlobal("process", { ...process, platform, argv: ["CubeSpace", "--setup-background"] });
    try {
      await import("../src/main/index");
      await vi.waitFor(() => expect(snapshots.length).toBeGreaterThan(0));
      for (const fn of snapshots) fn(OK);
      expect(mainWindows).toBe(0);
      for (const fn of downs) fn();
      expect(widget.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ title: "서비스 연결 끊김" }),
        OK.monitor.work,
      );
      for (const fn of snapshots) fn(OK);
      expect(widget.update).toHaveBeenLastCalledWith(expect.objectContaining({ title: "패드 연결" }), OK.monitor.work);
      expect(app.setLoginItemSettings).toHaveBeenCalledWith(expect.objectContaining({ openAtLogin: true }));
      app.emit("second-instance", {}, ["CubeSpace", "--background"]);
      expect(mainWindows).toBe(0);
      app.emit("second-instance", {}, ["CubeSpace"]);
      app.emit("second-instance", {}, ["CubeSpace"]);
      expect(mainWindows).toBe(1);
      expect(app.listenerCount("window-all-closed")).toBe(1);
      app.emit("before-quit", { preventDefault: vi.fn() });
      await vi.waitFor(() => expect(app.quit).toHaveBeenCalled());
      expect(shutdown).toHaveBeenCalledTimes(1);
      expect(widget.destroy).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

test("종료 중 core가 내보낸 스냅샷으로 AI 창을 다시 만들지 않는다", async () => {
  vi.resetModules();
  vi.clearAllMocks();
  snapshots.length = 0;
  downs.length = 0;
  app.removeAllListeners();
  let finish = () => {};
  shutdown.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
  vi.stubGlobal("process", { ...process, argv: ["CubeSpace", "--background"] });
  try {
    await import("../src/main/index");
    await vi.waitFor(() => expect(snapshots.length).toBeGreaterThan(0));
    app.emit("before-quit", { preventDefault: vi.fn() });
    aiUpdate.mockClear();
    // AI 창의 닫기는 숨기기로 막혀 있어, 여기서 다시 만들면 마지막 app.quit()이 끝나지 않는다
    for (const fn of snapshots) fn(OK);
    expect(aiUpdate).not.toHaveBeenCalled();
    finish();
    await vi.waitFor(() => expect(app.quit).toHaveBeenCalled());
  } finally {
    vi.unstubAllGlobals();
  }
});
