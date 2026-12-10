import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from "electron";
import { waitingStatus, trayStatus } from "./deviceStatus";
import type { HiddenAiWindow } from "./aiWindows";

// 상태 위젯을 오른쪽 클릭하면 여는 앱 메뉴. 메뉴 막대 · 트레이 아이콘 대신 위젯이 앱의 입구다.
// ✕는 창만 숨기고, 이 메뉴의 "종료"에서만 전부 끈다.
export function createWidgetMenu(getWindow: () => BrowserWindow, onQuit: () => void, onBrowserGuide: () => void) {
  const show = () => {
    const w = getWindow();
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
  };
  const actions: MenuItemConstructorOptions[] = [
    { label: "열기", click: show },
    {
      label: "브라우저 확장 설치 안내",
      click: () => {
        show();
        onBrowserGuide();
      },
    },
    { type: "separator" },
    { label: "종료", click: onQuit },
  ];
  let current: string[] = trayStatus(waitingStatus);
  let hidden: HiddenAiWindow[] = [];
  function popup(window: BrowserWindow) {
    Menu.buildFromTemplate([
      ...current.map((label) => ({ label, enabled: false })),
      { type: "separator" },
      ...hidden.map(({ name, reopen }) => ({ label: `큐브 ${name} AI 창 다시 열기`, click: reopen })),
      ...actions,
    ]).popup({ window });
  }
  return {
    show,
    popup,
    updateStatus(items: string[]) {
      current = items;
    },
    updateHidden(items: HiddenAiWindow[]) {
      hidden = items;
    },
  };
}
