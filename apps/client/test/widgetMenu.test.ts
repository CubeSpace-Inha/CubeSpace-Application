// @vitest-environment node
import type { BrowserWindow, MenuItemConstructorOptions } from "electron";
import { expect, it, vi } from "vitest";

const popup = vi.fn();
const menus = vi.fn((items: MenuItemConstructorOptions[]) => ({ items, popup }));
vi.mock("electron", () => ({ Menu: { buildFromTemplate: menus } }));
const { createWidgetMenu } = await import("../src/main/widgetMenu");

it("위젯 메뉴는 상태를 맨 위에 보여 주고, 열기 항목만 상세 창을 연다", () => {
  const main = vi.fn(() => ({ isMinimized: () => false, show: vi.fn(), focus: vi.fn() }) as unknown as BrowserWindow);
  const { updateStatus, popup: open } = createWidgetMenu(main, vi.fn(), vi.fn());
  const status = ["패드 연결", "A 18%", "B 충전 중 65%"];
  updateStatus(status);
  const widget = {} as BrowserWindow;
  open(widget);
  expect(popup).toHaveBeenCalledWith({ window: widget });
  const items = menus.mock.lastCall![0];
  expect(items.slice(0, 3)).toEqual(status.map((label) => ({ label, enabled: false })));
  expect(main).not.toHaveBeenCalled();
  const show = items.find((item) => item.label === "열기")!;
  Reflect.apply(show.click!, undefined, []);
  expect(main).toHaveBeenCalledOnce();
  expect(items.some((item) => item.label === "종료")).toBe(true);
});

it("위젯 메뉴에서 선택한 큐브의 AI 창만 다시 연다", () => {
  const main = vi.fn();
  const { updateHidden, popup: open } = createWidgetMenu(main, vi.fn(), vi.fn());
  const reopenA = vi.fn();
  const reopenB = vi.fn();
  updateHidden([
    { name: "A", reopen: reopenA },
    { name: "B", reopen: reopenB },
  ]);
  open({} as BrowserWindow);
  const entry = menus.mock.lastCall![0].find((item) => item.label === "큐브 B AI 창 다시 열기")!;
  Reflect.apply(entry.click!, undefined, []);
  expect(reopenB).toHaveBeenCalledOnce();
  expect(reopenA).not.toHaveBeenCalled();
  expect(main).not.toHaveBeenCalled();
  updateHidden([]);
  open({} as BrowserWindow);
  expect(menus.mock.lastCall![0].some((item) => item.label?.includes("AI 창 다시 열기"))).toBe(false);
});
