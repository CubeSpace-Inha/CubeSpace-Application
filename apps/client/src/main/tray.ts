import { Menu, nativeImage, Tray, type BrowserWindow, type MenuItemConstructorOptions } from "electron";
import { waitingStatus, trayStatus } from "./deviceStatus";
import type { HiddenAiWindow } from "./aiWindows";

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
  const mac = process.platform === "darwin";
  const tray = new Tray(mac ? nativeImage.createFromPath(icon).resize({ height: 18, width: 18 }) : icon);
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
  let current: string[] = [];
  let hidden: HiddenAiWindow[] = [];
  function updateMenu() {
    const menu = Menu.buildFromTemplate([
      ...current.map((label) => ({ label, enabled: false })),
      { type: "separator" },
      ...hidden.map(({ name, reopen }) => ({ label: `큐브 ${name} AI 창 다시 열기`, click: reopen })),
      ...actions,
    ]);
    tray.setContextMenu(menu);
  }
  function updateStatus(items: string[]) {
    const details = items.join("\n");
    if (details === current.join("\n")) return;
    current = items;
    tray.setToolTip("CUBE SPACE\n" + details);
    updateMenu();
  }
  function updateHidden(items: HiddenAiWindow[]) {
    hidden = items;
    updateMenu();
  }
  if (process.platform === "win32") tray.on("click", () => tray.popUpContextMenu());
  else if (!mac) tray.on("click", show);
  updateStatus(trayStatus(waitingStatus));
  return { tray, show, updateStatus, updateHidden };
}
