import { BrowserWindow, dialog, ipcMain, shell } from "electron";

// 계정 로그인 주소를 시스템 브라우저로 연다. https만 연다(file: · javascript: 같은 주소로 PC의 것을 열지 않게).
// 열지 못했거나 https가 아니면 false
export async function openLogin(url: string): Promise<boolean> {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    await shell.openExternal(u.href);
    return true;
  } catch {
    return false;
  }
}

// 본 창에서 열 수 있는 화면(ShellApi.openMain)
const MAIN_PATHS: readonly string[] = ["/home", "/presets", "/settings?group=ai"];

// 화면이 부르는 main 일: 폴더 고르기, 본 창 앞으로 가져와 화면 열기. getMain은 떠 있는 본 창이나 새로 만든 창을 준다
export function registerShell(getMain: () => BrowserWindow) {
  ipcMain.handle("shell:pickFolder", async (e): Promise<string | null> => {
    const opts = { properties: ["openDirectory" as const] };
    const from = BrowserWindow.fromWebContents(e.sender);
    const r = from ? await dialog.showOpenDialog(from, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });
  ipcMain.handle("shell:openMain", (_, path: unknown) => {
    if (typeof path !== "string" || !MAIN_PATHS.includes(path)) throw new Error("열 수 없는 화면이에요");
    const w = getMain();
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
    // 새로 만든 창이면 화면이 다 실린 뒤에 보낸다
    const go = () => w.webContents.send("shell:go", path);
    if (w.webContents.isLoading()) w.webContents.once("did-finish-load", go);
    else go();
  });
}
