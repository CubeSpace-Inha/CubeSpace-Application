import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from "electron";
import { join } from "node:path";
import { isAiCell, type Slot, type Snapshot } from "@cubespace/protocol";

// AI 모드 큐브가 맡은 칸(layout의 ai:<mac4>)마다 뜨는 창. 글을 입력받으므로 초점도 마우스도 받는다
export const AI_WINDOW_OPTS: BrowserWindowConstructorOptions = {
  frame: false,
  resizable: false,
  minimizable: false,
  maximizable: false,
  closable: true,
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
export const aiSlots = (s: Snapshot) =>
  s.layout.flatMap((p) => {
    if (!isAiCell(p.window)) return [];
    const mac4 = p.window.slice("ai:".length);
    const c = s.cubes.find((c) => c.mac4 === mac4);
    return c && c.mode === "ai" && c.xy ? [{ cube: c, rect: p.rect }] : [];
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

export type HiddenAiWindow = { name: string; reopen(): void };
type AiWindow = { win: BrowserWindow; bounds: Area; mac4: string; name: string; hidden: boolean; lifted: boolean };

export function createAiWindows(
  load: (w: BrowserWindow, slot: Slot) => void,
  onHiddenChange: (items: HiddenAiWindow[]) => void = () => {},
): {
  update(s: Snapshot): void;
  clear(): void; // 창을 모두 없앤다. 그 뒤에도 update가 다시 만든다
  open(slot: Slot): boolean; // 그 슬롯의 AI 창을 보이고 앞으로 가져와 초점을 준다. 창이 없으면(AI 모드가 아니거나 패드 밖) false
} {
  const wins = new Map<Slot, AiWindow>();

  function reopen(entry: AiWindow) {
    entry.hidden = false;
    entry.lifted = false;
    entry.win.show();
    publishHidden();
  }

  const publishHidden = () => {
    const items: HiddenAiWindow[] = [];
    for (const [slot, entry] of wins) {
      if (!entry.hidden) continue;
      items.push({
        name: entry.name,
        reopen() {
          if (wins.get(slot) !== entry || entry.win.isDestroyed()) return;
          reopen(entry);
        },
      });
    }
    onHiddenChange(items);
  };

  const drop = (slot: Slot) => {
    const e = wins.get(slot);
    if (e && !e.win.isDestroyed()) e.win.destroy();
    wins.delete(slot);
    if (e?.hidden) publishHidden();
  };

  return {
    update(s) {
      const slots = aiSlots(s);
      for (const [slot, entry] of wins) {
        if (entry.win.isDestroyed() || !slots.some(({ cube }) => cube.slot === slot && cube.mac4 === entry.mac4))
          drop(slot);
      }
      if (slots.length === 0) return;
      const area = workArea(s);
      for (const { cube, rect } of slots) {
        const { slot, name, mac4 } = cube;
        const bounds = aiBounds(rect, area);
        const e = wins.get(slot);
        if (!e) {
          const win = new BrowserWindow({
            ...AI_WINDOW_OPTS,
            webPreferences: { preload: join(__dirname, "../preload/index.js"), sandbox: true, contextIsolation: true },
          });
          const entry = { win, bounds, mac4, name, hidden: false, lifted: false };
          wins.set(slot, entry);
          const hide = () => {
            win.hide();
            entry.hidden = true;
            publishHidden();
          };
          win.webContents.ipc.on("ai-window:hide", hide);
          win.on("close", (event) => {
            event.preventDefault();
            hide();
          });
          win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
          load(win, slot);
          win.setBounds(bounds);
          win.showInactive(); // 입력 초점을 가져가지 않고 뜬다
        } else {
          if (!same(e.bounds, bounds)) {
            e.win.setBounds(bounds);
            e.bounds = bounds;
          }
          if (e.name !== name) {
            e.name = name;
            if (e.hidden) publishHidden();
          }
          if (e.hidden) {
            const live = s.pad.session === "up" && cube.link === "up";
            const placed = cube.state === "run" || cube.state === "idle" || cube.state === "protected";
            if (e.lifted && live && placed) reopen(e);
            else e.lifted = live && cube.state === "lifted";
          }
        }
      }
    },
    clear() {
      for (const slot of [...wins.keys()]) drop(slot);
    },
    open(slot) {
      const e = wins.get(slot);
      if (!e || e.win.isDestroyed()) return false;
      reopen(e); // 숨겨 둔 창은 다시 보이고, 떠 있는 창은 그대로 앞으로 온다
      e.win.focus();
      return true;
    },
  };
}
