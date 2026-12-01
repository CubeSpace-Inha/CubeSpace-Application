// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";

// 만든 창과 부른 메서드를 적어 두는 가짜 BrowserWindow
const made: { calls: string[] }[] = [];
vi.mock("electron", () => ({
  BrowserWindow: class {
    calls: string[] = [];
    constructor() {
      made.push(this);
    }
    setIgnoreMouseEvents() {}
    isDestroyed() {
      return false;
    }
    showInactive() {
      this.calls.push("show");
    }
    hide() {
      this.calls.push("hide");
    }
    destroy() {
      this.calls.push("destroy");
    }
  },
  screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }) },
}));
const { PICKER_WINDOW_OPTS, createPickerWindow, pickerShown } = await import("../src/main/pickerWindow");

const picking = (until: number) => ({
  ...OK,
  picker: { slot: 0 as const, kind: "window" as const, items: [], index: 0, level: 1 as const, until },
});

beforeEach(() => {
  vi.useFakeTimers();
  made.length = 0;
});
afterEach(() => vi.useRealTimers());

test("목록이 있으면 보이고 없으면 숨긴다", () => {
  expect(pickerShown({ ...OK, picker: null })).toBe(false);
  expect(pickerShown(picking(0))).toBe(true);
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

test("창은 미리 만들어 화면을 실어 두고, 목록이 생기면 보이고 사라지면 숨긴다", () => {
  const load = vi.fn();
  const p = createPickerWindow(load);
  expect(made).toHaveLength(1); // 첫 돌리기의 1.5초 안에 화면이 뜨도록 미리 만든다
  expect(load).toHaveBeenCalledTimes(1);
  p.update(picking(Date.now() + 1500));
  p.update({ ...OK, picker: null });
  expect(made[0]!.calls).toEqual(["show", "hide"]);
});

test("확정 시각이 지나도 소식이 없으면(core 끊김) 스스로 숨긴다", () => {
  const p = createPickerWindow(vi.fn());
  p.update(picking(Date.now() + 1500));
  vi.advanceTimersByTime(1500);
  expect(made[0]!.calls).toEqual(["show"]);
  vi.advanceTimersByTime(500);
  expect(made[0]!.calls).toEqual(["show", "hide"]);
});

test("더 돌리면 숨기는 시각도 미뤄진다", () => {
  const p = createPickerWindow(vi.fn());
  p.update(picking(Date.now() + 1500));
  vi.advanceTimersByTime(1000);
  p.update(picking(Date.now() + 1500));
  vi.advanceTimersByTime(1500);
  expect(made[0]!.calls).toEqual(["show", "show"]);
});

test("알림만 있어도 보이고, 알림 시각 + 0.5초 뒤 스스로 숨긴다", () => {
  const noting = (until: number) => ({
    ...OK,
    picker: null,
    notice: { slot: 0 as const, kind: "full4" as const, until },
  });
  expect(pickerShown(noting(0))).toBe(true);
  const p = createPickerWindow(vi.fn());
  p.update(noting(Date.now() + 2500));
  vi.advanceTimersByTime(2999);
  expect(made[0]!.calls).toEqual(["show"]);
  vi.advanceTimersByTime(1);
  expect(made[0]!.calls).toEqual(["show", "hide"]);
});

test("알림 칸이 없는 예전 core의 스냅샷이면 숨긴 채로 둔다", () => {
  const old = { ...OK, picker: null } as Record<string, unknown>;
  delete old["notice"];
  expect(pickerShown(old as never)).toBe(false);
});
