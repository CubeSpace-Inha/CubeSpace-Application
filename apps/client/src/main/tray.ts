import type { HiddenAiWindow } from "./aiWindows";
import { Menu, Tray, type BrowserWindow } from "electron";

// 트레이에 늘 남는다. ✕는 창만 숨기고, 트레이의 "종료"에서만 전부 끈다.
export function createTray(
  icon: string,
  getWindow: () => BrowserWindow,
  onQuit: () => void,
  onBrowserGuide: () => void,
) {
  const show = () => {
    const w = getWindow();
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
  };
  const tray = new Tray(icon);
  tray.setToolTip("CUBE SPACE");
  function updateHidden(items: HiddenAiWindow[]) {
    tray.setContextMenu(
      Menu.buildFromTemplate([
        ...items.map(({ name, reopen }) => ({ label: `큐브 ${name} AI 창 다시 열기`, click: reopen })),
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
      ]),
    );
  }
  updateHidden([]);
  tray.on("click", show);
  return { tray, show, updateHidden };
}
