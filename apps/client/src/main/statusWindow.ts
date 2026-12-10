import { BrowserWindow, screen, type Point, type Rectangle } from "electron";
import { join } from "node:path";
import type { Snapshot } from "@cubespace/protocol";
import { waitingStatus, widgetSize, type DeviceStatus } from "./deviceStatus";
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
  // 앱 창이 화면에 있는 동안은 같은 정보를 두 번 보여 주지 않게 위젯을 숨긴다.
  let hidden = false;
  let wide = false;
  let revision = 0;
  let compactFallback: ReturnType<typeof setTimeout> | undefined;
  // Windows에서 사용자가 옮긴 자리(가운데 x, 위 y). 없으면 작업 영역 위 가운데에 둔다.
  let anchor: Point | null = null;
  let drag: { cursor: Point; anchor: Point } | null = null;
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
    // 옮긴 위젯은 놓인 화면의 작업 영역을 기준으로 너비를 줄인다(좁은 보조 화면에서 넘치지 않게)
    const near = anchor ? screen.getDisplayNearestPoint(anchor).workArea : null;
    const width = Math.min(
      wide ? Math.max(compactWidth, widgetSize(status.cubes.length).width) : compactWidth,
      (near ?? area).width,
    );
    const height = wide ? widgetSize(status.cubes.length).height : 30;
    if (anchor && near) {
      // 펼쳐도 옮긴 자리를 지키되, 놓인 화면의 작업 영역 밖으로는 나가지 않게 한다.
      const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
      bounds = {
        x: Math.round(clamp(anchor.x - width / 2, near.x, near.x + near.width - width)),
        y: Math.round(clamp(anchor.y, near.y, near.y + near.height - height)),
        width,
        height,
      };
      win.setBounds(bounds);
      return;
    }
    const center = camera && display ? display.bounds.x + camera.center : area.x + area.width / 2;
    bounds = {
      x: Math.round(center - width / 2),
      y: camera && display ? Math.round(display.bounds.y + camera.bottom) : area.y + (mac ? 0 : 14),
      width,
      height,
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
    if (!ready || hidden) return;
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
  // Mac은 노치에 붙어 있어 옮기지 않는다.
  win.webContents.ipc.on("device:drag", (_event, phase: "start" | "move" | "end") => {
    if (mac) return;
    if (phase === "start") {
      drag = { cursor: screen.getCursorScreenPoint(), anchor: { x: bounds.x + bounds.width / 2, y: bounds.y } };
    } else if (phase === "move" && drag) {
      const p = screen.getCursorScreenPoint();
      anchor = { x: drag.anchor.x + p.x - drag.cursor.x, y: drag.anchor.y + p.y - drag.cursor.y };
      position();
    } else drag = null;
  });
  win.webContents.ipc.on("device:toggle", () => {
    suppressHover = expanded;
    expand(!expanded);
  });
  win.webContents.on("did-finish-load", () => {
    win.webContents.send("device:camera", cameraWidth);
    publish();
    if (!ready && !hidden) win.showInactive();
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
    setHidden(next: boolean) {
      if (next === hidden) return;
      hidden = next;
      if (next && expanded) expand(false);
      // 종료 중에는 위젯을 먼저 부순 뒤 본 창이 닫히며 다시 부르므로, 부서진 창은 건드리지 않는다
      if (!ready || win.isDestroyed()) return;
      if (next) win.hide();
      else win.showInactive();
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
