/// <reference types="electron-vite/node" />
import { app, BrowserWindow, dialog, ipcMain, Menu, screen } from "electron";
import { join } from "node:path";
import type { Prefs, Slot, Snapshot } from "@cubespace/protocol";
import icon from "../../resources/icon.png?asset"; // 앱 아이콘(흰 큐브와 패드 고리), 창 · 작업 표시줄 아이콘
import { showBrowserIconGuide } from "./browserIconGuide";
import { backgroundArg, backgroundLaunch, loginItemChange, setupArg } from "./desktopStartup";
import { closeAction } from "./closeAction";
import { createCoreClient } from "./coreClient";
import { relay } from "./ipc";
import { createAiWindows } from "./aiWindows";
import { createPickerWindow } from "./pickerWindow";
import { isCatalogSkillDocument } from "../skillSources";
import { openLogin, registerShell } from "./shell";
import { deviceStatus, trayStatus } from "./deviceStatus";
import { createStatusWindow } from "./statusWindow";
import { createWidgetMenu } from "./widgetMenu";

const devUrl = app.isPackaged ? undefined : process.env["ELECTRON_RENDERER_URL"];
let win: BrowserWindow | null = null;
let quitting = false;
let prefs: Prefs | null = null; // 마지막으로 받은 설정(창을 닫을 때 위젯으로 남길지 정한다)
let quit = () => {}; // 위젯 메뉴 "종료"와 같은 길. 앱이 뜬 뒤에 정해진다

function createWindow(): BrowserWindow {
  const { width, height } = screen.getPrimaryDisplay().workArea;
  const w = new BrowserWindow({
    width: Math.min(1440, width),
    height: Math.min(900, height),
    minWidth: 720,
    minHeight: 560,
    title: "CUBESPACE",
    icon,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: true,
      contextIsolation: true,
    },
  });

  // 목록의 고정 커밋 원문은 시스템 브라우저에서 열고 앱 창 생성은 막는다.
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (isCatalogSkillDocument(url)) void openLogin(url);
    return { action: "deny" };
  });

  // 개발: electron-vite 개발 서버, 배포: 빌드된 파일
  if (devUrl) {
    void w.loadURL(devUrl);
    // 기본 메뉴를 뺐으므로 개발 중에만 F12(개발자 도구) · Ctrl+R(새로고침)을 직접 단다
    w.webContents.on("before-input-event", (e, input) => {
      if (input.type !== "keyDown") return;
      if (input.key === "F12") w.webContents.toggleDevTools();
      else if (input.control && input.key.toLowerCase() === "r") w.webContents.reload();
      else return;
      e.preventDefault();
    });
  } else void w.loadFile(join(__dirname, "../renderer/index.html"));

  // ✕는 숨기기만 한다(위젯 상주). 위젯으로 남기가 꺼져 있으면 위젯 메뉴 "종료"와 같은 길로 끝낸다
  w.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    if (closeAction(prefs) === "quit") quit();
    else w.hide();
  });
  win = w;
  return w;
}

// 하나만 뜬다. 두 번째로 켜면 떠 있는 창을 보여 준다
if (!app.requestSingleInstanceLock()) app.quit();
else
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // 창 위 File · Edit · View · Window 메뉴 막대를 없앤다
    // electron-vite 개발 실행에만 있는 값으로 개발 견본 · 개발용 데이터 폴더를 가른다
    const devSeed = !!devUrl;
    const dataDir = devSeed ? join(app.getAppPath(), "../../.dev-data") : app.getPath("userData");
    const core = createCoreClient(app.getAppPath(), {
      dataDir,
      devSeed,
      resourcesPath: app.isPackaged ? process.resourcesPath : undefined,
      replaceRunning: app.isPackaged && process.argv.includes(setupArg),
    });
    const widget =
      process.platform === "win32" || process.platform === "darwin"
        ? createStatusWindow((w) => {
            if (devUrl) void w.loadURL(new URL("device-status.html", devUrl).href);
            else void w.loadFile(join(__dirname, "../renderer/device-status.html"));
          })
        : null;
    relay(core, widget?.win);
    // 고르기 목록 창: 같은 화면 묶음을 ?picker=1로 열어 목록만 그린다
    const picker = createPickerWindow((w) => {
      if (devUrl) void w.loadURL(`${devUrl}?picker=1`);
      else void w.loadFile(join(__dirname, "../renderer/index.html"), { search: "picker=1" });
    });
    core.onSnapshot(picker.update);
    let installing = process.argv.includes(setupArg);
    const setAutoStart = (openAtLogin: boolean) => {
      if (process.platform === "win32") {
        app.setLoginItemSettings({ openAtLogin, name: "CubeSpace", args: [backgroundArg] });
      } else if (process.platform === "darwin") {
        const service = { type: "agentService", serviceName: "org.cubespace.desktop.startup.plist" } as const;
        const { status } = app.getLoginItemSettings(service);
        if (openAtLogin && (status === "enabled" || status === "requires-approval")) return;
        if (!openAtLogin && status === "not-registered") return;
        app.setLoginItemSettings({ ...service, openAtLogin });
      }
    };
    core.onSnapshot((s) => {
      const next = s.settings.prefs;
      if (loginItemChange(app.isPackaged, installing, prefs?.autoStart, next.autoStart)) setAutoStart(next.autoStart);
      prefs = next;
    });
    quit = () => app.quit();
    let stopped = false;
    app.on("before-quit", (event) => {
      if (stopped) return;
      event.preventDefault();
      if (quitting) return;
      quitting = true;
      widget?.destroy();
      picker.destroy();
      aiWindows.clear();
      void core
        .shutdown()
        .catch((err: Error) => console.error(err.message))
        .finally(() => {
          stopped = true;
          app.quit();
        });
    });
    // 마지막 보조 창이 닫혀도 앱은 남아 다음 패드 입력을 받는다.
    app.on("window-all-closed", () => {});
    let guideOpen = false;
    const openGuide = async (firstRun: boolean) => {
      if (guideOpen) return;
      guideOpen = true;
      try {
        await showBrowserIconGuide(getMain(), dataDir, firstRun);
      } catch {
        dialog.showErrorBox(
          "브라우저 확장 설치 안내",
          "설치 안내를 준비하지 못했어요. 상태 위젯을 오른쪽 클릭한 메뉴에서 다시 시도해 주세요.",
        );
      } finally {
        guideOpen = false;
      }
    };
    function getMain() {
      if (win && !win.isDestroyed()) return win;
      const w = createWindow();
      // 앱 창이 보이면 위젯을 숨기고, 숨기거나 최소화하면 위젯이 대신 상태를 보여 준다.
      const syncWidget = () => widget?.setHidden(!w.isDestroyed() && w.isVisible() && !w.isMinimized());
      w.on("show", syncWidget).on("hide", syncWidget).on("minimize", syncWidget).on("restore", syncWidget);
      w.on("closed", () => widget?.setHidden(false));
      syncWidget();
      w.once("ready-to-show", () => void openGuide(true));
      return w;
    }
    registerShell(getMain, core);
    const { show, popup, updateStatus, updateHidden } = createWidgetMenu(getMain, quit, () => void openGuide(false));
    widget?.win.webContents.ipc.on("device:menu", () => popup(widget.win));
    // AI 창: AI 모드 큐브가 맡은 칸마다 ?ai=<슬롯>으로 연다
    const aiWindows = createAiWindows((w, slot) => {
      if (devUrl) void w.loadURL(`${devUrl}?ai=${slot}`);
      else void w.loadFile(join(__dirname, "../renderer/index.html"), { search: `ai=${slot}` });
    }, updateHidden);
    // 화면의 "AI 창 열기"(ShellApi.openAiWindow). 슬롯은 0~5 정수만 받는다
    ipcMain.handle("shell:openAiWindow", (_, slot: unknown) => {
      if (typeof slot !== "number" || !Number.isInteger(slot) || slot < 0 || slot > 5)
        throw new Error("열 수 없는 창이에요");
      aiWindows.open(slot as Slot);
    });
    // 종료 중에 다시 만든 AI 창은 닫기를 숨기기로 막아 종료를 멈추게 한다
    core.onSnapshot((s) => {
      if (!quitting) aiWindows.update(s);
    });
    core.onDown(aiWindows.clear);
    let monitor: Snapshot["monitor"]["work"] = null;
    const displayStatus = (s: Snapshot | null) => {
      if (quitting) return;
      const status = deviceStatus(s);
      if (s) monitor = s.monitor.work;
      widget?.update(status, monitor);
      updateStatus(trayStatus(status));
    };
    core.onSnapshot(displayStatus);
    // 큐브로 창을 새로 배치할 때마다 큐브에 배정되지 않는 앱 창이 앞을 가리지 않게 내린다. 상태는 위젯이 보여 준다.
    // 처음 받은 스냅샷은 기준으로만 쓴다: 앱을 켜자마자 이미 놓인 배치로 창을 내리지 않는다.
    let placed: Set<string> | undefined;
    core.onSnapshot((s) => {
      const next = new Set(s.layout.map((p) => p.window));
      const added = placed && [...next].some((id) => !placed!.has(id));
      if (added && win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) win.minimize();
      placed = next;
    });
    core.onDown(() => displayStatus(null));
    if (!backgroundLaunch(app.isPackaged, process.argv)) getMain();
    app.on("second-instance", (_event, args) => {
      if (app.isPackaged && args.includes(setupArg)) {
        installing = true;
        if (prefs) setAutoStart(prefs.autoStart);
      }
      if (!backgroundLaunch(app.isPackaged, args)) show();
    });
    // Finder에서 이미 백그라운드로 도는 설치본을 열 때 같은 창을 보여 준다.
    app.on("activate", show);
  });
