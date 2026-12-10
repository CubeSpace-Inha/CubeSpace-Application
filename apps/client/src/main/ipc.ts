import { BrowserWindow, ipcMain } from "electron";
import type { ApiMethod } from "@cubespace/protocol";
import type { CoreClient } from "./coreClient";
import { openLogin } from "./shell";

// renderer(preload) ↔ core 중계. 호출은 그대로 넘기고, 스냅샷은 앱 화면에 밀어준다.
// 계정 연결만 core가 준 로그인 주소를 여기서 시스템 브라우저로 열고, 화면에는 주소 대신 ""을 넘긴다
export function relay(core: CoreClient, statusWindow?: BrowserWindow) {
  ipcMain.handle("core:call", async (_, method: ApiMethod, args: unknown[]) => {
    const r = await core.call(method, args);
    if (method !== "connectAccount") return r;
    if (typeof r === "string" && r !== "" && !(await openLogin(r))) {
      void core.call("disconnectAccount", []).catch(() => {}); // 열지 못한 로그인의 기다림을 접는다
      throw new Error("브라우저를 열지 못했어요");
    }
    return "";
  });
  core.onSnapshot((s) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (w !== statusWindow) w.webContents.send("core:snapshot", s);
    }
  });
}
