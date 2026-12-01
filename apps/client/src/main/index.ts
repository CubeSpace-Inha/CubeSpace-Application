/// <reference types="electron-vite/node" />
import { app, BrowserWindow, Menu } from "electron";
import { join } from "node:path";
import type { Prefs } from "@cubespace/protocol";
import icon from "../../resources/icon.png?asset"; // 로고 시안 I, 창 · 작업 표시줄 · 트레이 아이콘
import { closeAction } from "./closeAction";
import { createCoreClient } from "./coreClient";
import { relay } from "./ipc";
import { createAiWindows } from "./aiWindows";
import { createPickerWindow } from "./pickerWindow";
import { registerShell } from "./shell";
import { createTray } from "./tray";

let win: BrowserWindow | null = null;
let quitting = false;
let prefs: Prefs | null = null; // 마지막으로 받은 설정(창을 닫을 때 트레이에 남길지 정한다)
let quit = () => {}; // 트레이 "종료"와 같은 길. 앱이 뜬 뒤에 정해진다

function createWindow(): BrowserWindow {
  const w = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 560,
    title: "CUBE SPACE",
    icon,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: true,
      contextIsolation: true,
    },
  });

  // 화면은 새 창을 열 수 없다(로그인 주소는 main이 ipc.ts · shell.ts에서 연다)
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  // 개발: electron-vite 개발 서버, 배포: 빌드된 파일
  const devUrl = process.env["ELECTRON_RENDERER_URL"];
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

  // ✕는 숨기기만 한다(트레이 상주). 트레이에 남기가 꺼져 있으면 트레이 "종료"와 같은 길로 끝낸다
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
    const devUrl = process.env["ELECTRON_RENDERER_URL"];
    const devSeed = !!devUrl;
    const dataDir = devSeed ? join(app.getAppPath(), "../../.dev-data") : app.getPath("userData");
    const core = createCoreClient(app.getAppPath(), { dataDir, devSeed });
    relay(core);
    // 고르기 목록 창: 같은 화면 묶음을 ?picker=1로 열어 목록만 그린다
    const picker = createPickerWindow((w) => {
      if (devUrl) void w.loadURL(`${devUrl}?picker=1`);
      else void w.loadFile(join(__dirname, "../renderer/index.html"), { search: "picker=1" });
    });
    core.onSnapshot(picker.update);
    // AI 창: AI 모드 큐브가 맡은 칸마다 ?ai=<슬롯>으로 연다
    const aiWindows = createAiWindows((w, slot) => {
      if (devUrl) void w.loadURL(`${devUrl}?ai=${slot}`);
      else void w.loadFile(join(__dirname, "../renderer/index.html"), { search: `ai=${slot}` });
    });
    core.onSnapshot(aiWindows.update);
    // core가 꺼지면 AI 창을 거둔다(닫기 단추가 없는 창이라). 다시 붙으면 오는 스냅샷이 다시 띄운다
    core.onDown(aiWindows.clear);
    registerShell(() => win ?? createWindow());
    core.onSnapshot((s) => {
      prefs = s.settings.prefs;
    });
    quit = () => {
      quitting = true;
      picker.destroy();
      aiWindows.clear();
      core.shutdown();
      app.quit();
    };
    createWindow();
    const { show } = createTray(icon, () => win ?? createWindow(), quit);
    app.on("second-instance", show);
  });
