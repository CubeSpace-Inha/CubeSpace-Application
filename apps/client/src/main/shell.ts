import { BrowserWindow, dialog, ipcMain, shell, type WebContents } from "electron";
import { lstat } from "node:fs/promises";
import type { CubeSpaceApi } from "@cubespace/protocol";
import type { CoreClient } from "./coreClient";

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

// 답 속 링크. http · https만 연다(file: · javascript: 같은 주소로 PC의 것을 열지 않게)
async function openLink(url: unknown): Promise<boolean> {
  try {
    const u = new URL(url as string);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    await shell.openExternal(u.href);
    return true;
  } catch {
    return false;
  }
}

// 본 창에서 열 수 있는 화면(ShellApi.openMain)
const MAIN_PATHS: readonly string[] = ["/home", "/presets", "/settings?group=ai"];

// 화면이 부르는 main 일: 폴더 고르기, 본 창 앞으로 가져와 화면 열기, 링크 · 작업 파일 열기.
// getMain은 떠 있는 본 창이나 새로 만든 창을 준다. core는 작업 파일 경로 검사를 맡긴다
export function registerShell(getMain: () => BrowserWindow, core: Pick<CoreClient, "call">) {
  ipcMain.handle("shell:openLink", (_, url: unknown) => openLink(url));
  // 화면이 준 경로는 열지 않고, core가 기록의 작업 폴더로 검사해 돌려준 실경로만 연다.
  // Office(reveal)는 실행하지 않고 파일 탐색기에서 그 파일을 골라 보이기만 한다
  ipcMain.handle("shell:openAiFile", async (_, runId: unknown, path: unknown) => {
    const { path: real, reveal } = (await core.call("resolveAiFile", [runId, path])) as Awaited<
      ReturnType<CubeSpaceApi["resolveAiFile"]>
    >;
    // core 검사 뒤 그 자리가 링크 · 폴더로 바뀌었으면 열지 않는다(검사와 열기 사이 틈을 좁힌다)
    const st = await lstat(real).catch(() => null);
    if (!st?.isFile()) throw new Error("파일이 바뀌었어요. 다시 열어 주세요");
    if (reveal) return shell.showItemInFolder(real);
    if (await shell.openPath(real)) throw new Error("파일을 열지 못했어요");
  });
  ipcMain.handle("shell:pickFolder", async (e): Promise<string | null> => {
    const opts = { properties: ["openDirectory" as const] };
    const from = BrowserWindow.fromWebContents(e.sender);
    const r = from ? await dialog.showOpenDialog(from, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });
  // 본 창 화면이 shell:go를 듣고 있는지(ready)와 아직 못 보낸 경로(pending). 보내는 쪽이 듣는 쪽보다 먼저일 수 있어 약속으로 맞춘다
  const states = new WeakMap<WebContents, { ready: boolean; pending: string | null }>();
  const stateOf = (wc: WebContents) => {
    let s = states.get(wc);
    if (!s) {
      const st = { ready: false, pending: null as string | null };
      s = st;
      states.set(wc, st);
      wc.on("did-start-loading", () => (st.ready = false)); // 다시 실리면 화면이 새로 듣기 시작할 때까지 기다린다
      wc.on("destroyed", () => (st.ready = false));
    }
    return s;
  };
  ipcMain.handle("shell:ready", (e): string | null => {
    const s = stateOf(e.sender);
    s.ready = true;
    const p = s.pending;
    s.pending = null;
    return p;
  });
  ipcMain.handle("shell:unready", (e) => {
    stateOf(e.sender).ready = false;
  });
  // 창 이동에 필요한 손쉬운 사용 권한 화면. Mac에만 있는 화면이다
  ipcMain.handle("shell:openAccess", async () => {
    if (process.platform !== "darwin") return;
    await shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility");
  });
  ipcMain.handle("shell:openMain", (_, path: unknown) => {
    if (typeof path !== "string" || !MAIN_PATHS.includes(path)) throw new Error("열 수 없는 화면이에요");
    const w = getMain();
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
    const s = stateOf(w.webContents);
    if (s.ready) w.webContents.send("shell:go", path);
    else s.pending = path; // 더 나중 경로가 앞의 것을 대신한다
  });
}
