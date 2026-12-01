import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/parts.css";
import { App } from "./App";
import { PickerScreen } from "./screens/PickerScreen";
import type { CubeSpaceApi } from "@cubespace/protocol";

declare global {
  interface Window {
    cubeSpace?: CubeSpaceApi; // preload/index.ts
  }
}

const params = new URLSearchParams(location.search);

// preload가 연 core 연결을 쓴다. 개발용 미리보기(브라우저, preview:web)에서만 ?scn=의 견본으로 가짜 API를 만든다.
// import.meta.env.DEV가 배포 빌드에서 false로 바뀌어 이 갈래와 가짜 API는 빌드에서 빠진다.
async function connect(): Promise<CubeSpaceApi> {
  if (window.cubeSpace) return window.cubeSpace;
  if (import.meta.env.DEV) {
    const [{ createFakeApi }, { FIXTURES }] = await Promise.all([import("./dev/fakeApi"), import("./dev/fixtures")]);
    return createFakeApi(FIXTURES[params.get("scn") ?? "good"] ?? FIXTURES.good).api;
  }
  throw new Error("Electron에서만 실행돼요(window.cubeSpace 없음)");
}
const bridge = await connect();

// 고르기 목록 창은 ?picker=1로 열려 목록만 그린다
const picker = params.has("picker");
if (picker) document.documentElement.classList.add("pickhost");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {picker ? (
      <PickerScreen api={bridge} />
    ) : (
      <BrowserRouter>
        <App api={bridge} />
      </BrowserRouter>
    )}
  </StrictMode>,
);
