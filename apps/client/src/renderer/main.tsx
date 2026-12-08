import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, MemoryRouter } from "react-router";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/parts.css";
import { App } from "./App";
import { PickerScreen } from "./screens/PickerScreen";
import type { CubeSpaceApi } from "@cubespace/protocol";
import type { ShellApi } from "../shell";
import { parseAiSlot } from "./model/aiSlot";
import { AiScreen } from "./screens/AiScreen";

declare global {
  interface Window {
    cubeSpace?: CubeSpaceApi; // preload/index.ts
    cubeShell?: ShellApi; // preload/index.ts
  }
}

const params = new URLSearchParams(location.search);

// preload가 연 core 연결을 쓴다. 개발용 미리보기(브라우저, preview:web)에서만 ?scn=의 견본으로 가짜 API를 만든다.
// import.meta.env.DEV가 배포 빌드에서 false로 바뀌어 이 갈래와 가짜 API는 빌드에서 빠진다.
async function connect(): Promise<CubeSpaceApi> {
  if (window.cubeSpace) return window.cubeSpace;
  if (import.meta.env.DEV) {
    const [{ createFakeApi }, { FIXTURES }] = await Promise.all([import("./dev/fakeApi"), import("./dev/fixtures")]);
    const scene = params.get("scn");
    if (scene === "archive") {
      const { DEFAULT_SKILLS, catalogSkill } = await import("../../../core/src/skills/catalog");
      const snapshot = structuredClone(FIXTURES.good!);
      snapshot.skills = [
        ...DEFAULT_SKILLS.map((item) =>
          catalogSkill(
            item,
            snapshot.skills.some((s) => s.id === item.id && s.installed),
          ),
        ),
        ...snapshot.skills.filter((s) => s.source === "pc"),
      ];
      return createFakeApi(snapshot).api;
    }
    return createFakeApi(FIXTURES[scene ?? "good"] ?? FIXTURES.good).api;
  }
  throw new Error("Electron에서만 실행돼요(window.cubeSpace 없음)");
}
const bridge = await connect();

// 앱 main이 맡는 일의 다리. 미리보기(브라우저)에서만 가짜를 쓴다
async function connectShell(): Promise<ShellApi> {
  if (window.cubeShell) return window.cubeShell;
  if (import.meta.env.DEV) return (await import("./dev/fakeShell")).fakeShell;
  throw new Error("Electron에서만 실행돼요(window.cubeShell 없음)");
}
const shell = await connectShell();

// AI 창은 ?ai=<슬롯>으로 열려 그 슬롯 큐브의 화면을 그린다
const ai = parseAiSlot(params.get("ai"));
if (ai !== null) document.documentElement.classList.add("aihost");

// 고르기 목록 창은 ?picker=1로 열려 목록만 그린다
// file: 문서에서 /home으로 이동하면 설치 폴더 밖의 파일을 찾으므로 창 안에서 경로를 관리한다.
const Router = location.protocol === "file:" ? MemoryRouter : BrowserRouter;
const picker = params.has("picker");
if (picker) document.documentElement.classList.add("pickhost");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {ai !== null ? (
      <AiScreen api={bridge} shell={shell} slot={ai} />
    ) : picker ? (
      <PickerScreen api={bridge} />
    ) : (
      <Router>
        <App api={bridge} shell={shell} />
      </Router>
    )}
  </StrictMode>,
);
