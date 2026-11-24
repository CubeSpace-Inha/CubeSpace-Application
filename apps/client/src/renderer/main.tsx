import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import { App } from "./App";
import { PickerScreen } from "./screens/PickerScreen";
import type { CubeSpaceApi } from "@cubespace/protocol";

declare global {
  interface Window {
    cubeSpace?: CubeSpaceApi; // preload/index.ts
  }
}

// preload가 연 core 연결을 쓴다
const bridge = window.cubeSpace;
if (!bridge) throw new Error("Electron에서만 실행돼요(window.cubeSpace 없음)");

// 고르기 목록 창은 ?picker=1로 열려 목록만 그린다
const picker = new URLSearchParams(location.search).has("picker");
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
