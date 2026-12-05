// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { aiCell, type Snapshot } from "@cubespace/protocol";
import { OK } from "../src/renderer/dev/fixtures";

type Display = { workArea: { x: number; y: number; width: number; height: number }; bounds: Display["workArea"] };
const made: { calls: unknown[][]; denied: boolean }[] = [];
let displays: Display[] = [];
const dip: unknown[] = [];
vi.mock("electron", () => ({
  BrowserWindow: class {
    calls: unknown[][] = [];
    denied = false;
    destroyed = false;
    webContents = {
      setWindowOpenHandler: (fn: () => { action: string }) => {
        this.denied = fn().action === "deny";
      },
    };
    constructor(public opts: unknown) {
      made.push(this);
    }
    isDestroyed() {
      return this.destroyed;
    }
    setBounds(b: unknown) {
      this.calls.push(["setBounds", b]);
    }
    showInactive() {
      this.calls.push(["show"]);
    }
    destroy() {
      this.destroyed = true;
      this.calls.push(["destroy"]);
    }
  },
  screen: {
    getPrimaryDisplay: () => displays[0],
    getDisplayMatching: (r: { x: number; y: number }) =>
      displays.find((d) => r.x >= d.bounds.x && r.x < d.bounds.x + d.bounds.width) ?? displays[0],
    screenToDipRect: (_: unknown, r: unknown) => (dip.push(r), r),
  },
}));
const { AI_WINDOW_OPTS, aiBounds, aiSlots, createAiWindows } = await import("../src/main/aiWindows");

const display = (x: number, y: number, width: number, height: number): Display => ({
  workArea: { x, y: y + 25, width, height: height - 25 },
  bounds: { x, y, width, height },
});
const main = display(0, 0, 1440, 900);
const left = display(-1920, 0, 1920, 1080);

// OK 견본: B(슬롯 1, mac4 7C:22)가 AI 모드로 오른쪽 위 1/4 칸을 맡는다
const withMonitor = (work: [number, number, number, number] | null): Snapshot => ({
  ...OK,
  monitor: { ...OK.monitor, work },
});

beforeEach(() => {
  made.length = 0;
  dip.length = 0;
  displays = [main];
});
afterEach(() => vi.unstubAllGlobals());

test("aiBounds는 작업 영역 기준으로 반올림한 정수 사각형을 준다", () => {
  expect(aiBounds([0.5, 0, 1, 0.5], { x: 0, y: 25, width: 1440, height: 875 })).toEqual({
    x: 720,
    y: 25,
    width: 720,
    height: 438,
  });
});

test("aiSlots는 ai 칸만 고르고, 그 큐브가 없거나 창 모드이거나 패드 밖이면 뺀다", () => {
  expect(aiSlots(OK)).toEqual([{ slot: 1, rect: [0.5, 0, 1, 0.5] }]);
  const edit = (f: (c: Snapshot["cubes"][number]) => Snapshot["cubes"][number]): Snapshot => ({
    ...OK,
    cubes: OK.cubes.map((c) => (c.mac4 === "7C:22" ? f(c) : c)),
  });
  expect(aiSlots(edit((c) => ({ ...c, mode: "window" })))).toEqual([]);
  expect(aiSlots(edit((c) => ({ ...c, xy: null })))).toEqual([]);
  expect(aiSlots({ ...OK, cubes: OK.cubes.filter((c) => c.mac4 !== "7C:22") })).toEqual([]);
  expect(aiSlots({ ...OK, layout: [{ window: aiCell("ZZ:ZZ"), rect: [0, 0, 1, 1] }] })).toEqual([]);
});

test("창 옵션: 테두리 없음, 크기·최소화·최대화·닫기·전체 화면 불가, 작업 표시줄 없음, 처음엔 숨김", () => {
  expect(AI_WINDOW_OPTS).toMatchObject({
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
  });
  expect(AI_WINDOW_OPTS.focusable).not.toBe(false); // 글을 입력받는다
});

test("칸이 생기면 창을 만들어 슬롯과 함께 load하고 setBounds 뒤 showInactive", () => {
  const load = vi.fn();
  const a = createAiWindows(load);
  a.update(OK);
  expect(made).toHaveLength(1);
  expect(load).toHaveBeenCalledWith(made[0], 1);
  expect(made[0]!.denied).toBe(true);
  expect(made[0]!.calls).toEqual([["setBounds", { x: 720, y: 25, width: 720, height: 438 }], ["show"]]);
});

test("같은 스냅샷이 또 오면 setBounds를 다시 부르지 않고, 사각형이 바뀌면 setBounds만 다시", () => {
  const a = createAiWindows(vi.fn());
  a.update(OK);
  a.update(OK);
  expect(made).toHaveLength(1);
  expect(made[0]!.calls).toHaveLength(2);
  a.update({ ...OK, layout: [{ window: aiCell("7C:22"), rect: [0.5, 0, 1, 1] }] });
  expect(made[0]!.calls.slice(2)).toEqual([["setBounds", { x: 720, y: 25, width: 720, height: 875 }]]);
});

test("칸이 없어지면 그 창을 destroy하고, clear()는 남은 창을 모두 없앤다", () => {
  const a = createAiWindows(vi.fn());
  a.update(OK);
  a.update({ ...OK, layout: [] });
  expect(made[0]!.calls.at(-1)).toEqual(["destroy"]);
  a.update(OK);
  expect(made).toHaveLength(2);
  a.clear();
  expect(made[1]!.calls.at(-1)).toEqual(["destroy"]);
});

test("clear() 뒤에도 쓸 수 있다: 다음 update가 창을 새로 만든다(core가 다시 붙은 뒤의 스냅샷)", () => {
  const load = vi.fn();
  const a = createAiWindows(load);
  a.update(OK);
  a.clear();
  expect(made[0]!.calls.at(-1)).toEqual(["destroy"]);
  a.update(OK);
  expect(made).toHaveLength(2);
  expect(load).toHaveBeenLastCalledWith(made[1], 1);
  expect(made[1]!.calls).toEqual([["setBounds", { x: 720, y: 25, width: 720, height: 438 }], ["show"]]);
});

test("work가 둘째 모니터이면 그 화면에 놓이고, 화면 목록 차례가 뒤집혀도 같다", () => {
  for (const list of [
    [main, left],
    [left, main],
  ]) {
    made.length = 0;
    displays = list;
    createAiWindows(vi.fn()).update(withMonitor([-1920, 0, 1920, 1080]));
    expect(made[0]!.calls[0]).toEqual(["setBounds", { x: -960, y: 25, width: 960, height: 528 }]);
  }
});

test("work가 null이면 주 화면", () => {
  displays = [left, main];
  createAiWindows(vi.fn()).update(withMonitor(null));
  expect(made[0]!.calls[0]).toEqual(["setBounds", { x: -960, y: 25, width: 960, height: 528 }]);
});

test("Windows에서만 screenToDipRect를 거친다", () => {
  const w = withMonitor([0, 0, 1440, 900]);
  vi.stubGlobal("process", { ...process, platform: "darwin" });
  createAiWindows(vi.fn()).update(w);
  expect(dip).toEqual([]);
  vi.stubGlobal("process", { ...process, platform: "win32" });
  createAiWindows(vi.fn()).update(w);
  expect(dip).toEqual([{ x: 0, y: 0, width: 1440, height: 900 }]);
});

test("큐브의 슬롯이 바뀌면 옛 창을 없애고 새 창을 만든다", () => {
  const a = createAiWindows(vi.fn());
  a.update(OK);
  a.update({ ...OK, cubes: OK.cubes.map((c) => (c.mac4 === "7C:22" ? { ...c, slot: 4 as const } : c)) });
  expect(made).toHaveLength(2);
  expect(made[0]!.calls.at(-1)).toEqual(["destroy"]);
  expect(made[1]!.calls.map((c) => c[0])).toEqual(["setBounds", "show"]);
});

test("밖에서 없어진 창은 다시 쓰지 않고 다음 update에 새로 만든다", () => {
  const a = createAiWindows(vi.fn());
  a.update(OK);
  (made[0] as unknown as { destroyed: boolean }).destroyed = true;
  a.update(OK);
  expect(made).toHaveLength(2);
  expect(made[1]!.calls.map((c) => c[0])).toEqual(["setBounds", "show"]);
});
