import { BrowserWindow, screen, type Rectangle } from "electron";
import { join } from "node:path";
import type { Snapshot } from "@cubespace/protocol";
import { waitingStatus, type DeviceStatus } from "./deviceStatus";
import { workArea } from "./workArea";

import { readMacCameras, type CameraMap } from "./macCamera";

type Work = Snapshot["monitor"]["work"];

export function createStatusWindow(load: (w: BrowserWindow) => void) {
  const mac = process.platform === "darwin";
  let cameras: CameraMap = {};
  let readGeneration = 0;
  let cameraWidth = 0;
  let bounds: Rectangle;
  let suppressHover = false;
  let awaySince = 0;
  let work: Work = null;
  let status = waitingStatus;
  let expanded = false;
  let ready = false;
  let wide = false;
  let revision = 0;
  let compactFallback: ReturnType<typeof setTimeout> | undefined;
  const win = new BrowserWindow({
    title: "CUBE SPACE 상태",
    show: false,
    frame: false,
    // macOS의 창 마스크가 베젤에 닿는 직각을 다시 깎지 않게 한다.
    roundedCorners: !mac,
    enableLargerThanScreen: mac,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    closable: false,
    minimizable: false,
    maximizable: false,
    webPreferences: { preload: join(__dirname, "../preload/status.js"), sandbox: true, contextIsolation: true },
  });
  function position() {
    const area = workArea(work);
    const display = mac ? screen.getDisplayMatching(area) : null;
    const camera = display ? cameras[display.id] : undefined;
    const compactWidth = camera ? Math.round(camera.width) : 144;
    const nextCameraWidth = camera ? compactWidth : 0;
    if (nextCameraWidth !== cameraWidth) {
      cameraWidth = nextCameraWidth;
      if (ready) win.webContents.send("device:camera", cameraWidth);
    }
    const width = Math.min(
      wide ? Math.max(compactWidth, 256, 64 + (1 + status.cubes.length) * 92) : compactWidth,
      area.width,
    );
    const center = camera && display ? display.bounds.x + camera.center : area.x + area.width / 2;
    bounds = {
      x: Math.round(center - width / 2),
      y: camera && display ? Math.round(display.bounds.y + camera.bottom) : area.y + (mac ? 0 : 14),
      width,
      height: wide ? 156 : 30,
    };
    win.setBounds(bounds);
  }
  function refreshDisplays() {
    position();
    if (!mac) return;
    const id = ++readGeneration;
    void readMacCameras().then((next) => {
      if (id !== readGeneration) return;
      cameras = next;
      position();
    });
  }
  refreshDisplays();
  screen.on("display-metrics-changed", refreshDisplays);
  screen.on("display-removed", refreshDisplays);
  screen.on("display-added", refreshDisplays);
  const publish = () => win.webContents.send("device:status", status, expanded, revision);
  function compact(id: number) {
    if (id !== revision || expanded || !wide) return;
    clearTimeout(compactFallback);
    wide = false;
    position();
  }
  function expand(next: boolean) {
    clearTimeout(compactFallback);
    const id = ++revision;
    expanded = next;
    awaySince = 0;
    if (next) {
      wide = true;
      position();
    } else {
      // 렌더러가 멈춰도 투명한 큰 창이 다른 앱의 입력을 계속 가리지 않게 한다.
      compactFallback = setTimeout(() => compact(id), 1200);
    }
    if (ready) publish();
  }
  // 보이지 않는 창 영역을 늘리지 않고 가장자리 근처의 포인터도 감지한다.
  const hover = setInterval(() => {
    if (!ready) return;
    const p = screen.getCursorScreenPoint();
    const margin = expanded ? 14 : 10;
    const near =
      p.x >= bounds.x - margin &&
      p.x < bounds.x + bounds.width + margin &&
      p.y >= bounds.y - margin &&
      p.y < bounds.y + bounds.height + margin;
    if (near) {
      awaySince = 0;
      if (!expanded && !suppressHover) expand(true);
    } else {
      suppressHover = false;
      if (!expanded) return;
      if (!awaySince) awaySince = Date.now();
      else if (Date.now() - awaySince >= 220) expand(false);
    }
  }, 50);
  win.webContents.ipc.on("device:compact", (_event, id: number) => compact(id));
  win.webContents.ipc.on("device:toggle", () => {
    suppressHover = expanded;
    expand(!expanded);
  });
  win.webContents.on("did-finish-load", () => {
    win.webContents.send("device:camera", cameraWidth);
    publish();
    if (!ready) win.showInactive();
    ready = true;
  });
  load(win);
  return {
    win,
    update(next: DeviceStatus, monitor: Work) {
      if (monitor?.join() !== work?.join()) {
        work = monitor;
        position();
      }
      if (JSON.stringify(status) === JSON.stringify(next)) return;
      const resize = expanded && next.cubes.length !== status.cubes.length;
      status = next;
      if (resize) position();
      if (ready) publish();
    },
    destroy() {
      readGeneration++;
      clearInterval(hover);
      clearTimeout(compactFallback);
      screen.off("display-metrics-changed", refreshDisplays);
      screen.off("display-removed", refreshDisplays);
      screen.off("display-added", refreshDisplays);
      win.destroy();
    },
  };
}
