import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from "electron";
import { join } from "node:path";
import type { Snapshot } from "@cubespace/protocol";

// 큐브를 돌릴 때 주 화면 가운데에 뜨는 고르기 목록 창. 초점을 가져가지 않고 입력도 받지 않는다.
export const PICKER_W = 940;
export const PICKER_H = 210;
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

export const pickerShown = (s: Snapshot): boolean => s.picker !== null;

export function createPickerWindow(load: (w: BrowserWindow) => void): { update(s: Snapshot): void; destroy(): void } {
  let win: BrowserWindow | null = null;

  function ensure(): BrowserWindow {
    if (win && !win.isDestroyed()) return win;
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
    const w = new BrowserWindow({
      ...PICKER_WINDOW_OPTS,
      x: Math.round(x + (width - PICKER_W) / 2),
      y: Math.round(y + (height - PICKER_H) / 2),
      webPreferences: { preload: join(__dirname, "../preload/index.js"), sandbox: true, contextIsolation: true },
    });
    w.setIgnoreMouseEvents(true);
    load(w);
    win = w;
    return w;
  }

  return {
    update(s) {
      if (pickerShown(s)) ensure().showInactive();
      else if (win && !win.isDestroyed()) win.hide();
    },
    destroy() {
      if (win && !win.isDestroyed()) win.destroy();
      win = null;
    },
  };
}
