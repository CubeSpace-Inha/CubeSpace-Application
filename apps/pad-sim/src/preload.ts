import { contextBridge, ipcRenderer } from "electron";
import type { DialLevel, LayoutItem, LedPic, PadCube, Xy } from "@cubespace/protocol";
import type { FakeWindow } from "./fakeWin";

// 화면에 window.sim을 연다. 조작은 main을 거쳐 가상 패드 · 가짜 창으로 간다(채널 이름 = "sim:" + 메서드 이름).

export type SimState = {
  cubes: PadCube[];
  padOn: boolean;
  coreConnected: boolean;
  dockPower: boolean;
  finding: string | null; // 찾기를 받아 깜빡이는 큐브 id
  live: ({ pic: LedPic; at: number } | null)[]; // 큐브마다 지금 그림(at = 받은 시각 ms)
  win: { enabled: boolean; windows: FakeWindow[]; layout: LayoutItem[] };
  log: string[]; // 최근 30줄, 오래된 것부터
};

export type SimApi = {
  state(): Promise<SimState>;
  onState(fn: (s: SimState) => void): () => void;
  cube(id: string, xy: Xy | null): Promise<void>;
  dial(id: string, level: DialLevel): Promise<void>;
  tap(id: string, n: 1 | 2 | 3): Promise<void>;
  padButton(): Promise<void>;
  lowVolt(id: string, on: boolean): Promise<void>;
  asleep(id: string, on: boolean): Promise<void>;
  link(id: string, link: "up" | "down"): Promise<void>;
  lift(id: string): Promise<void>;
  dock(id: string, on: boolean): Promise<void>;
  dockPower(on: boolean): Promise<void>;
  battery(id: string, pct: number): Promise<void>;
  pad(on: boolean): Promise<void>;
  winEnable(on: boolean): Promise<void>;
  winAdd(exe: string): Promise<void>;
  winClose(hwnd: string): Promise<void>;
  winNoResponse(hwnd: string, on: boolean): Promise<void>;
};

// Record로 적어 두면 SimApi에 메서드가 늘었을 때 여기서 타입 오류가 난다
const METHODS: Record<Exclude<keyof SimApi, "onState">, true> = {
  state: true,
  cube: true,
  dial: true,
  tap: true,
  padButton: true,
  lowVolt: true,
  asleep: true,
  link: true,
  lift: true,
  dock: true,
  dockPower: true,
  battery: true,
  pad: true,
  winEnable: true,
  winAdd: true,
  winClose: true,
  winNoResponse: true,
};

const calls = Object.fromEntries(
  Object.keys(METHODS).map((m) => [m, (...args: unknown[]) => ipcRenderer.invoke(`sim:${m}`, ...args)]),
) as Omit<SimApi, "onState">;

contextBridge.exposeInMainWorld("sim", {
  ...calls,
  onState(fn: (s: SimState) => void) {
    const h = (_: unknown, s: SimState) => fn(s);
    ipcRenderer.on("sim:state", h);
    return () => void ipcRenderer.off("sim:state", h);
  },
} satisfies SimApi);
