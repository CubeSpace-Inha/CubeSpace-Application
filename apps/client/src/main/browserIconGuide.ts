import { dialog, shell, type BrowserWindow } from "electron";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import manifest from "../../../browser-icons/manifest.json?raw";
import worker from "../../../browser-icons/worker.mjs?raw";
import tabs from "../../../browser-icons/tabs.mjs?raw";

export async function showBrowserIconGuide(win: BrowserWindow, dataDir: string, firstRun: boolean) {
  const seen = join(dataDir, "browser-icon-guide-seen");
  if (firstRun && existsSync(seen)) return;
  const folder = join(dataDir, "browser-icons");
  const { response } = await dialog.showMessageBox(win, {
    type: "info",
    message: "큐브에 현재 탭의 사이트 아이콘을 표시할까요?",
    detail:
      "Chrome·Edge 확장을 추가하면 탭을 바꿀 때마다 큐브의 아이콘도 바뀝니다. 나중에 설치하려면 화면 위 CubeSpace 상태 위젯을 오른쪽 클릭한 메뉴에서 ‘브라우저 확장 설치 안내’를 여세요.",
    buttons: ["확장 폴더 열기", "나중에"],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (response === 0) {
    // 브라우저가 다음 실행에도 같은 경로에서 압축해제된 확장을 읽는다.
    await mkdir(folder, { recursive: true });
    for (const [name, content] of Object.entries({
      "manifest.json": manifest,
      "worker.mjs": worker,
      "tabs.mjs": tabs,
    })) {
      await writeFile(join(folder, name), content);
    }
    const error = await shell.openPath(folder);
    if (error) throw new Error(error);
    await dialog.showMessageBox(win, {
      type: "info",
      message: "브라우저에 확장을 추가하세요",
      detail: [
        "1. 사용할 브라우저의 주소창에 다음 주소를 입력하세요.\nChrome  ·  chrome://extensions\nEdge  ·  edge://extensions",
        "2. 개발자 모드를 켜고 ‘압축해제된 확장 프로그램을 로드합니다’(Edge는 ‘압축 풀린 파일 로드’)를 누르세요.",
        `3. 방금 열린 browser-icons 폴더를 선택하세요.\n${folder}`,
        "브라우저 창을 큐브에 연결하고 탭을 바꿔 아이콘을 확인하세요. 여러 프로필을 쓰면 필요한 프로필마다 추가하세요.",
      ].join("\n\n"),
      buttons: ["닫기"],
    });
  }
  if (firstRun) {
    await mkdir(dataDir, { recursive: true });
    await writeFile(seen, "");
  }
}
