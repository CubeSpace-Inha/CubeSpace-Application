import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from "electron";
import { join } from "node:path";
import { isAiCell, type Slot, type Snapshot } from "@cubespace/protocol";

// AI 모드 큐브가 맡은 칸(layout의 ai:<mac4>)마다 뜨는 창. 글을 입력받으므로 초점도 마우스도 받는다
export const AI_WINDOW_OPTS: BrowserWindowConstructorOptions = {
  frame: false,
  resizable: false,
  minimizable: false,
  maximizable: false,
  closable: false, // destroy()로만 없어진다
  fullscreenable: false,
  skipTaskbar: true,
  show: false,
};

type Rect = [number, number, number, number];
type Area = { x: number; y: number; width: number; height: number };

// 작업 영역(area)을 기준으로 정규화 사각형을 화면 좌표(정수)로 바꾼다
export const aiBounds = (rect: Rect, area: Area) => {
  const x0 = Math.round(area.x + rect[0] * area.width);
  const y0 = Math.round(area.y + rect[1] * area.height);
  const x1 = Math.round(area.x + rect[2] * area.width);
  const y1 = Math.round(area.y + rect[3] * area.height);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};

// layout의 ai 칸 가운데 그 mac4의 큐브가 AI 모드이고 패드 위인 것만
export const aiSlots = (s: Snapshot): { slot: Slot; rect: Rect }[] =>
  s.layout.flatMap((p) => {
    if (!isAiCell(p.window)) return [];
    const mac4 = p.window.slice("ai:".length);
    const c = s.cubes.find((c) => c.mac4 === mac4);
    return c && c.mode === "ai" && c.xy ? [{ slot: c.slot, rect: p.rect }] : [];
  });

// 고른 모니터(work = 창 어댑터가 준 물리 픽셀 작업 영역)가 놓인 화면의 작업 영역(DIP). 없으면 주 화면
export function workArea(s: Snapshot): Area {
  const work = s.monitor.work;
  if (!work) return screen.getPrimaryDisplay().workArea;
  let rect: Area = { x: work[0], y: work[1], width: work[2], height: work[3] };
  if (process.platform === "win32") rect = screen.screenToDipRect(null, rect);
  return screen.getDisplayMatching(rect).workArea;
}

const same = (a: Area, b: Area) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

export function createAiWindows(load: (w: BrowserWindow, slot: Slot) => void): {
  update(s: Snapshot): void;
  clear(): void; // 창을 모두 없앤다. 그 뒤에도 update가 다시 만든다
} {
  const wins = new Map<Slot, { win: BrowserWindow; bounds: Area }>();

  const drop = (slot: Slot) => {
    const e = wins.get(slot);
    if (e && !e.win.isDestroyed()) e.win.destroy();
    wins.delete(slot);
  };

  return {
    update(s) {
      const slots = aiSlots(s);
      for (const slot of [...wins.keys()]) if (!slots.some((x) => x.slot === slot)) drop(slot);
      if (slots.length === 0) return;
      const area = workArea(s);
      for (const { slot, rect } of slots) {
        const bounds = aiBounds(rect, area);
        let e = wins.get(slot);
        if (e && e.win.isDestroyed()) e = undefined;
        if (!e) {
          const win = new BrowserWindow({
            ...AI_WINDOW_OPTS,
            webPreferences: { preload: join(__dirname, "../preload/index.js"), sandbox: true, contextIsolation: true },
          });
          win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
          load(win, slot);
          win.setBounds(bounds);
          win.showInactive(); // 입력 초점을 가져가지 않고 뜬다
          wins.set(slot, { win, bounds });
        } else if (!same(e.bounds, bounds)) {
          e.win.setBounds(bounds);
          e.bounds = bounds;
        }
      }
    },
    clear() {
      for (const slot of [...wins.keys()]) drop(slot);
    },
  };
}
