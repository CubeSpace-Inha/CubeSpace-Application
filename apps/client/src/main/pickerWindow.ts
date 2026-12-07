import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from "electron";
import { join } from "node:path";
import type { Snapshot } from "@cubespace/protocol";

// 큐브를 돌릴 때 주 화면 가운데에 뜨는 고르기 목록 창. 초점을 가져가지 않고 입력도 받지 않는다.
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

export function createPickerWindow(load: (w: BrowserWindow) => void): { update(s: Snapshot): void; destroy(): void } {
  let win: BrowserWindow | null = null;
  let stale: ReturnType<typeof setTimeout> | undefined;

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
      if (!pickerShown(s)) return hide();
      ensure().showInactive();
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
