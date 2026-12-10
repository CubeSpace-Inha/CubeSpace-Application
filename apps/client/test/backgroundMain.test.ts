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
const snapshots: ((s: typeof OK) => void)[] = [];
vi.mock("electron", () => ({
  app,
  Menu: { setApplicationMenu() {}, buildFromTemplate: () => [] },
  Tray: class extends EventEmitter {
    setContextMenu() {}
    setToolTip() {}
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
    onDown() {},
    shutdown,
  }),
}));
vi.mock("../src/main/ipc", () => ({ relay() {} }));
vi.mock("../src/main/shell", () => ({ registerShell() {} }));
vi.mock("../src/main/pickerWindow", () => ({ createPickerWindow: () => ({ update() {}, destroy() {} }) }));
vi.mock("../src/main/aiWindows", () => ({ createAiWindows: () => ({ update() {}, clear() {} }) }));

test("설치 실행은 창 없이 장치를 준비하고 명시적으로 다시 열 때 한 창만 만든다", async () => {
  vi.stubGlobal(
    "process",
    Object.assign(Object.create(process), {
      argv: ["CubeSpace", "--setup-background"],
    }),
  );
  try {
    await import("../src/main/index");
    await vi.waitFor(() => expect(snapshots.length).toBeGreaterThan(0));
    for (const fn of snapshots) fn(OK);
    expect(mainWindows).toBe(0);
    if (["win32", "darwin"].includes(process.platform)) {
      expect(app.setLoginItemSettings).toHaveBeenCalledWith(expect.objectContaining({ openAtLogin: true }));
    }
    app.emit("second-instance", {}, ["CubeSpace", "--background"]);
    expect(mainWindows).toBe(0);
    app.emit("second-instance", {}, ["CubeSpace"]);
    app.emit("second-instance", {}, ["CubeSpace"]);
    expect(mainWindows).toBe(1);
    expect(app.listenerCount("window-all-closed")).toBe(1);
    app.emit("before-quit", { preventDefault: vi.fn() });
    await vi.waitFor(() => expect(app.quit).toHaveBeenCalled());
    expect(shutdown).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
