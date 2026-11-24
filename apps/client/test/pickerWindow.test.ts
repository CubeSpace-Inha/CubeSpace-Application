// @vitest-environment node
import { expect, test, vi } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";

vi.mock("electron", () => ({ BrowserWindow: class {}, screen: {} }));
const { PICKER_WINDOW_OPTS, pickerShown } = await import("../src/main/pickerWindow");

test("목록이 있으면 보이고 없으면 숨긴다", () => {
  expect(pickerShown({ ...OK, picker: null })).toBe(false);
  expect(pickerShown({ ...OK, picker: { slot: 0, kind: "window", items: [], index: 0, until: 0 } })).toBe(true);
});

test("창 옵션: 테두리·배경 없음, 항상 위, 초점·작업 표시줄 없음, 처음엔 숨김", () => {
  expect(PICKER_WINDOW_OPTS).toMatchObject({
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    show: false,
  });
});
