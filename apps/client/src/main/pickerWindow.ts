import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from "electron";
import { join } from "node:path";
import type { Snapshot } from "@cubespace/protocol";
import { workArea } from "./workArea";

// 큐브를 돌릴 때 뜨는 고르기 목록 창. 고른 모니터 작업 영역의 가운데에 고정으로 뜨고(돌려서 가리키는 창이 바뀌어도
// 따라 움직이지 않는다), 초점을 가져가지 않고 입력도 받지 않는다.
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

// 작업 영역(area) 가운데. 영역이 목록보다 작으면 영역에 맞춘다
export function pickerBounds(area: Area): Area {
  const width = Math.min(PICKER_W, area.width);
  const height = Math.min(PICKER_H, area.height);
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height,
  };
}

export function createPickerWindow(load: (w: BrowserWindow) => void): { update(s: Snapshot): void; destroy(): void } {
  let win: BrowserWindow | null = null;
  let stale: ReturnType<typeof setTimeout> | undefined;
  let placed: string | null = null; // 마지막으로 둔 자리(같으면 다시 옮기지 않는다)

  function ensure(): BrowserWindow {
    if (win && !win.isDestroyed()) return win;
    const w = new BrowserWindow({
      ...PICKER_WINDOW_OPTS,
      ...pickerBounds(screen.getPrimaryDisplay().workArea),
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
      const w = ensure();
      // 고른 모니터의 가운데에 고정. 돌려서 가리키는 창이 바뀌어도 옮기지 않고, 모니터가 바뀔 때만 옮긴다
      const bounds = pickerBounds(workArea(s.monitor.work));
      if (JSON.stringify(bounds) !== placed) {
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
