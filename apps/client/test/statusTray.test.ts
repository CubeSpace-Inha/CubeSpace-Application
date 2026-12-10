// @vitest-environment node
import { EventEmitter } from "node:events";
import type { BrowserWindow, MenuItemConstructorOptions } from "electron";
import { afterEach, expect, it, vi } from "vitest";

const popup = vi.fn();
const menus = vi.fn((items: MenuItemConstructorOptions[]) => items);
const setTitle = vi.fn(),
  setToolTip = vi.fn();
vi.mock("electron", () => ({
  Menu: { buildFromTemplate: menus },
  nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
  Tray: class extends EventEmitter {
    setTitle = setTitle;
    setToolTip = setToolTip;
    setContextMenu() {}
    popUpContextMenu = popup;
  },
}));
const { createTray } = await import("../src/main/tray");
afterEach(() => vi.unstubAllGlobals());

it.each(["darwin", "win32"])("%s 큐브 아이콘은 상태 메뉴를 열고 열기 항목만 상세 창을 연다", (platform) => {
  vi.stubGlobal("process", { ...process, platform });
  const main = vi.fn(() => ({ isMinimized: () => false, show: vi.fn(), focus: vi.fn() }) as unknown as BrowserWindow);
  const { tray, updateStatus } = createTray("icon", main, vi.fn(), vi.fn());
  const status = ["패드 연결", "A 18%", "B 충전 중 65%"];
  menus.mockClear();
  updateStatus(status);
  updateStatus(status);
  expect(setTitle).not.toHaveBeenCalled();
  expect(menus).toHaveBeenCalledTimes(1);
  const items = menus.mock.lastCall![0];
  expect(items.slice(0, 3)).toEqual(status.map((label) => ({ label, enabled: false })));
  tray.emit("click");
  if (platform === "win32") expect(popup).toHaveBeenCalledOnce();
  expect(main).not.toHaveBeenCalled();
  const open = items.find((item) => item.label === "열기")!;
  Reflect.apply(open.click!, undefined, []);
  expect(main).toHaveBeenCalledOnce();
});

it.each(["win32", "darwin"])("%s의 트레이에서 선택한 큐브의 AI 창만 다시 연다", (platform) => {
  vi.stubGlobal("process", { ...process, platform });
  const main = vi.fn();
  const { updateHidden } = createTray("icon", main, vi.fn(), vi.fn());
  const reopenA = vi.fn();
  const reopenB = vi.fn();
  updateHidden([
    { name: "A", reopen: reopenA },
    { name: "B", reopen: reopenB },
  ]);
  const entry = menus.mock.lastCall![0].find((item) => item.label === "큐브 B AI 창 다시 열기")!;
  Reflect.apply(entry.click!, undefined, []);
  expect(reopenB).toHaveBeenCalledOnce();
  expect(reopenA).not.toHaveBeenCalled();
  expect(main).not.toHaveBeenCalled();
  updateHidden([]);
  expect(menus.mock.lastCall![0].some((item) => item.label?.includes("AI 창 다시 열기"))).toBe(false);
});
