import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from "electron";
import { join } from "node:path";
import type { Snapshot } from "@cubespace/protocol";
import { workArea } from "./workArea";

// 큐브를 돌릴 때 뜨는 고르기 목록 창. 지금 가리키는 창의 한가운데에 뜨고(자리를 모르면 주 화면 가운데),
// 초점을 가져가지 않고 입력도 받지 않는다.
export const PICKER_W = 940;
export const PICKER_H = 240; // 목록 + 알림 한 줄
export const PICKER_WINDOW_OPTS: BrowserWindowConstructorOptions = {
  width: PICKER_W,
  height: PICKER_H,
  frame: false,
  transparent: true,
  alwaysOnTop: true,
  focusable: false,
  skipTaskbar: true,
  resizable: false,
  show: false,
};

// != null: 알림 칸이 없는 예전 core의 스냅샷도 "없음"으로 본다
export const pickerShown = (s: Snapshot): boolean => s.picker != null || s.notice != null;
const STALE_MS = 500; // 다음 칸 시각 뒤에도 소식이 없을 때 기다리는 시간

type Area = { x: number; y: number; width: number; height: number };
type Rect = [number, number, number, number];

// 정규화 자리(rect)의 가운데에 목록을 두되 작업 영역(area) 밖으로 나가지 않게 한다
export function pickerBounds(rect: Rect, area: Area): Area {
  const width = Math.min(PICKER_W, area.width);
  const height = Math.min(PICKER_H, area.height);
  const cx = area.x + ((rect[0] + rect[2]) / 2) * area.width;
  const cy = area.y + ((rect[1] + rect[3]) / 2) * area.height;
  const clamp = (v: number, lo: number, span: number) => Math.min(Math.max(Math.round(v), lo), lo + span);
  return {
    x: clamp(cx - width / 2, area.x, area.width - width),
    y: clamp(cy - height / 2, area.y, area.height - height),
    width,
    height,
  };
}

// 주 화면 가운데(자리를 모를 때)
function centerBounds(): Area {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  const w = Math.min(PICKER_W, width);
  return { x: Math.round(x + (width - w) / 2), y: Math.round(y + (height - PICKER_H) / 2), width: w, height: PICKER_H };
}

export function createPickerWindow(load: (w: BrowserWindow) => void): { update(s: Snapshot): void; destroy(): void } {
  let win: BrowserWindow | null = null;
  let stale: ReturnType<typeof setTimeout> | undefined;
  let placed: string | null = null; // 마지막으로 둔 자리(같으면 다시 옮기지 않는다)
  let open = false; // 고르기 목록이 열려 있었는지(새로 열리면 자리를 다시 정한다)

  function ensure(): BrowserWindow {
    if (win && !win.isDestroyed()) return win;
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
    const windowWidth = Math.min(PICKER_W, width);
    const w = new BrowserWindow({
      ...PICKER_WINDOW_OPTS,
      width: windowWidth,
      x: Math.round(x + (width - windowWidth) / 2),
      y: Math.round(y + (height - PICKER_H) / 2),
      webPreferences: { preload: join(__dirname, "../preload/index.js"), sandbox: true, contextIsolation: true },
    });
    w.setIgnoreMouseEvents(true);
    load(w);
    win = w;
    return w;
  }

  const hide = () => {
    if (win && !win.isDestroyed()) win.hide();
  };
  ensure(); // 첫 돌리기에 목록이 바로 보이도록 화면을 미리 실어 둔다

  return {
    update(s) {
      clearTimeout(stale);
      if (!pickerShown(s)) {
        open = false;
        return hide();
      }
      const w = ensure();
      // 지금 가리키는 창의 한가운데로. 자리 없는 줄(최소화 · 묶지 않음)이면 열려 있던 자리에 그대로 둔다
      const item = s.picker?.kind === "window" ? s.picker.items[s.picker.index] : undefined;
      const bounds = item?.rect
        ? pickerBounds(item.rect, workArea(s.monitor.work))
        : !s.picker || !open
          ? centerBounds()
          : null;
      open = !!s.picker;
      if (bounds && JSON.stringify(bounds) !== placed) {
        placed = JSON.stringify(bounds);
        w.setBounds(bounds);
      }
      w.showInactive();
      // core가 끊기면 닫으라는 소식이 오지 않는다. 목록의 다음 칸 · 알림 사라짐 가운데 늦은 시각이 지나면 스스로 숨긴다
      const until = Math.max(s.picker?.until ?? 0, s.notice?.until ?? 0);
      stale = setTimeout(hide, Math.max(0, until - Date.now()) + STALE_MS);
    },
    destroy() {
      clearTimeout(stale);
      if (win && !win.isDestroyed()) win.destroy();
      win = null;
    },
  };
}
