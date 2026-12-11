// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { EventEmitter } from "node:events";
import { aiCell, type Snapshot } from "@cubespace/protocol";
import { OK } from "../src/renderer/dev/fixtures";

type Display = { workArea: { x: number; y: number; width: number; height: number }; bounds: Display["workArea"] };
const made: (EventEmitter & { calls: unknown[][]; denied: boolean; webContents: { ipc: EventEmitter } })[] = [];
let displays: Display[] = [];
const dip: unknown[] = [];
vi.mock("electron", () => ({
  BrowserWindow: class extends EventEmitter {
    calls: unknown[][] = [];
    denied = false;
    destroyed = false;
    minimized = false;
    webContents = {
      ipc: new EventEmitter(),
      setWindowOpenHandler: (fn: () => { action: string }) => {
        this.denied = fn().action === "deny";
      },
    };
    constructor(public opts: unknown) {
      super();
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
    hide() {
      this.calls.push(["hide"]);
    }
    show() {
      this.calls.push(["reopen"]);
    }
    focus() {
      this.calls.push(["focus"]);
    }
    isMinimized() {
      return this.minimized;
    }
    restore() {
      this.minimized = false;
      this.calls.push(["restore"]);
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
  expect(aiSlots(OK)).toEqual([{ cube: OK.cubes[1], rect: [0.5, 0, 1, 0.5] }]);
  const edit = (f: (c: Snapshot["cubes"][number]) => Snapshot["cubes"][number]): Snapshot => ({
    ...OK,
    cubes: OK.cubes.map((c) => (c.mac4 === "7C:22" ? f(c) : c)),
  });
  expect(aiSlots(edit((c) => ({ ...c, mode: "window" })))).toEqual([]);
  expect(aiSlots(edit((c) => ({ ...c, xy: null })))).toEqual([]);
  expect(aiSlots({ ...OK, cubes: OK.cubes.filter((c) => c.mac4 !== "7C:22") })).toEqual([]);
  expect(aiSlots({ ...OK, layout: [{ window: aiCell("ZZ:ZZ"), rect: [0, 0, 1, 1] }] })).toEqual([]);
});

test("창 옵션: macOS는 다른 앱처럼 제목 줄(닫기 · 최소화 · 확대) 아래에 화면을 붙이고, Windows는 테두리 없이 두며, 전체 화면은 막는다", () => {
  expect(AI_WINDOW_OPTS.frame).toBe(process.platform === "darwin");
  expect(AI_WINDOW_OPTS.titleBarStyle).toBeUndefined();
  expect(AI_WINDOW_OPTS).toMatchObject({
    resizable: true,
    minimizable: true,
    maximizable: true,
    closable: true,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
  });
  expect(AI_WINDOW_OPTS.focusable).not.toBe(false); // 글을 입력받는다
});

test("창을 닫으면 다음 스냅샷에서도 숨겨 두고 위젯 메뉴에서 같은 창을 다시 연다", () => {
  const hidden = vi.fn();
  const a = createAiWindows(vi.fn(), hidden);
  a.update(OK);
  const preventDefault = vi.fn();
  made[0]!.emit("close", { preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
  expect(made[0]!.calls.at(-1)).toEqual(["hide"]);
  a.update({ ...OK, layout: [{ window: aiCell("7C:22"), rect: [0, 0, 1, 1] }] });
  expect(made[0]!.calls.slice(3)).toEqual([["setBounds", { x: 0, y: 25, width: 1440, height: 875 }]]);
  expect(hidden.mock.lastCall![0]).toMatchObject([{ name: "B" }]);
  hidden.mock.lastCall![0][0].reopen();
  expect(made[0]!.calls.at(-1)).toEqual(["reopen"]);
  expect(hidden).toHaveBeenLastCalledWith([]);
  expect(made).toHaveLength(1);
});

test("숨긴 큐브가 빠지거나 같은 슬롯의 새 큐브로 바뀌면 새 창을 보인다", () => {
  const hidden = vi.fn();
  const a = createAiWindows(vi.fn(), hidden);
  a.update(OK);
  made[0]!.webContents.ipc.emit("ai-window:hide");
  expect(made[0]!.calls.at(-1)).toEqual(["hide"]);
  const replacement = {
    ...OK,
    cubes: OK.cubes.map((c) => (c.slot === 1 ? { ...c, mac4: "AB:CD" } : c)),
    layout: [{ window: aiCell("AB:CD"), rect: [0, 0, 1, 1] as [number, number, number, number] }],
  };
  a.update(replacement);
  expect(made[0]!.calls.at(-1)).toEqual(["destroy"]);
  expect(hidden).toHaveBeenLastCalledWith([]);
  expect(made[1]!.calls.at(-1)).toEqual(["show"]);
  made[1]!.emit("close", { preventDefault() {} });
  a.update({ ...OK, layout: [] });
  expect(hidden).toHaveBeenLastCalledWith([]);
  a.update(OK);
  expect(made[2]!.calls.at(-1)).toEqual(["show"]);
});

test("연결된 큐브를 살짝 들었다 놓으면 그 큐브의 숨긴 창만 다시 연다", () => {
  const s = structuredClone(OK);
  const b = s.cubes[1]!;
  const second = s.cubes[0]!;
  second.mode = "ai";
  s.layout.push({ window: aiCell(second.mac4), rect: [0, 0, 0.5, 1] });
  const hidden = vi.fn();
  const a = createAiWindows(vi.fn(), hidden);
  a.update(s);
  for (const win of made) win.webContents.ipc.emit("ai-window:hide");
  expect(hidden.mock.lastCall![0]).toHaveLength(2);
  b.xy = [70, 50];
  a.update(s);
  b.state = "lifted";
  a.update(s);
  s.pad.session = "lost";
  a.update(s);
  s.pad.session = "up";
  b.state = "idle";
  a.update(s);
  b.state = "lifted";
  a.update(s);
  b.link = "down";
  a.update(s);
  b.link = "up";
  b.state = "idle";
  a.update(s);
  expect(hidden.mock.lastCall![0]).toHaveLength(2);
  b.state = "lifted";
  a.update(s);
  a.update(s);
  expect(hidden.mock.lastCall![0]).toHaveLength(2);
  b.state = "idle";
  a.update(s);
  a.update(s);
  expect(hidden.mock.lastCall![0]).toMatchObject([{ name: second.name }]);
  expect(made[0]!.calls.filter(([action]) => action === "reopen")).toHaveLength(1);
  expect(made[1]!.calls.at(-1)).toEqual(["hide"]);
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

test("open은 숨긴 창을 다시 보이고, 떠 있는 창은 앞으로 가져와 초점을 준다", () => {
  const hidden = vi.fn();
  const a = createAiWindows(vi.fn(), hidden);
  a.update(OK);
  made[0]!.webContents.ipc.emit("ai-window:hide");
  expect(a.open(1)).toBe(true);
  expect(made[0]!.calls.slice(-2)).toEqual([["reopen"], ["focus"]]);
  expect(hidden).toHaveBeenLastCalledWith([]);
  made[0]!.calls.length = 0;
  expect(a.open(1)).toBe(true); // 이미 떠 있다
  expect(made[0]!.calls).toEqual([["reopen"], ["focus"]]);
  expect(made).toHaveLength(1);
});

test("open은 최소화한 창을 되살린다", () => {
  const a = createAiWindows(vi.fn());
  a.update(OK);
  (made[0] as unknown as { minimized: boolean }).minimized = true;
  made[0]!.calls.length = 0;
  expect(a.open(1)).toBe(true);
  expect(made[0]!.calls).toEqual([["restore"], ["reopen"], ["focus"]]);
});

test("open은 창이 없는 슬롯(AI 모드가 아니거나 패드 밖)이면 아무것도 열지 않고 false", () => {
  const a = createAiWindows(vi.fn(), vi.fn());
  a.update(OK);
  expect(a.open(0)).toBe(false);
  expect(a.open(1)).toBe(true);
  a.clear();
  expect(a.open(1)).toBe(false);
});
