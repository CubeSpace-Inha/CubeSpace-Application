// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";

// 만든 창과 부른 메서드를 적어 두는 가짜 BrowserWindow
const made: { calls: string[]; bounds: unknown[] }[] = [];
vi.mock("electron", () => ({
  BrowserWindow: class {
    calls: string[] = [];
    bounds: unknown[] = [];
    constructor() {
      made.push(this);
    }
    setIgnoreMouseEvents() {}
    setBounds(b: unknown) {
      this.bounds.push(b);
    }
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
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }),
    // 조작 모니터: 받은 자리(OK 견본 work = 1920 × 1040)가 그대로 그 화면의 작업 영역이다
    getDisplayMatching: (r: unknown) => ({ workArea: r }),
    screenToDipRect: (_: unknown, r: unknown) => r,
  },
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
  expect(made).toHaveLength(1); // 첫 돌리기에 화면이 바로 뜨도록 미리 만든다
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

// 창 줄 둘(자리 있음) + 최소화 창(자리 없음) + 묶지 않음
const items = [
  { id: "w1", title: "a", sub: "", rect: [0.5, 0, 1, 0.5] as [number, number, number, number] },
  { id: "w2", title: "b", sub: "", rect: [0, 0, 0.2, 0.2] as [number, number, number, number] },
  { id: "w4", title: "c", sub: "" },
  { id: "none", title: "묶지 않음", sub: "" },
];
const at = (index: number, work = OK.monitor.work) => ({
  ...OK,
  monitor: { ...OK.monitor, work },
  picker: { slot: 0 as const, kind: "window" as const, items, index, level: 1 as const, until: Date.now() + 1000 },
});

test("목록은 고른 모니터 작업 영역의 가운데에 뜬다(#77)", () => {
  const p = createPickerWindow(vi.fn());
  p.update(at(0));
  expect(made[0]!.bounds.at(-1)).toEqual({ x: 490, y: 400, width: 940, height: 240 }); // 1920 × 1040 가운데
});

test("돌려서 가리키는 창이 바뀌어도(자리 있는 창 · 가장자리 창 · 자리 없는 줄) 목록은 움직이지 않는다(#77)", () => {
  const p = createPickerWindow(vi.fn());
  p.update(at(0));
  const first = made[0]!.bounds.at(-1);
  const n = made[0]!.bounds.length;
  for (const i of [1, 2, 3, 0]) p.update(at(i));
  expect(made[0]!.bounds.length).toBe(n); // 다시 옮기지 않았다
  expect(made[0]!.bounds.at(-1)).toEqual(first);
});

test("알림만 떠도 같은 가운데에 뜬다", () => {
  const p = createPickerWindow(vi.fn());
  p.update({ ...OK, picker: null, notice: { slot: 0 as const, kind: "full4" as const, until: Date.now() + 1000 } });
  expect(made[0]!.bounds.at(-1)).toEqual({ x: 490, y: 400, width: 940, height: 240 });
});

test("모니터를 바꾸면 그 모니터의 가운데로 옮긴다", () => {
  const p = createPickerWindow(vi.fn());
  p.update(at(0));
  p.update(at(0, [1920, 0, 1280, 720])); // 두 번째 모니터 1280 × 720
  expect(made[0]!.bounds.at(-1)).toEqual({ x: 2090, y: 240, width: 940, height: 240 });
});

test("작업 영역이 목록보다 작으면 영역에 맞춘다", () => {
  const p = createPickerWindow(vi.fn());
  p.update(at(0, [0, 0, 800, 200]));
  expect(made[0]!.bounds.at(-1)).toEqual({ x: 0, y: 0, width: 800, height: 200 });
});
