import { useEffect, useRef } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router";
import type { CubeSpaceApi } from "@cubespace/protocol";
import type { ShellApi } from "../shell";
import { AppLayout } from "./layout/AppLayout";
import { NowScreen } from "./screens/NowScreen";
import { LedScreen } from "./screens/LedScreen";
import { PresetsScreen } from "./screens/PresetsScreen";
import { SettingsScreen } from "./screens/SettingsScreen";

// 화면 넷: 지금 · 프리셋 · LED · 설정. 그 밖의 경로는 지금으로 보낸다.
// shell: AI 창이 본 창에 화면을 열라고 보낼 때(shell:go) 받는다
export function App({ api, shell }: { api: CubeSpaceApi; shell?: ShellApi }) {
  const navigate = useNavigate();
  const go = useRef(navigate);
  useEffect(() => {
    go.current = navigate;
  }, [navigate]);
  useEffect(() => shell?.onGo((path) => void go.current(path)), [shell]); // 듣기는 화면이 사는 동안 한 번
  return (
    <Routes>
      <Route element={<AppLayout api={api} shell={shell} />}>
        <Route path="/home" element={<NowScreen />} />
        <Route path="/presets" element={<PresetsScreen />} />
        <Route path="/led" element={<LedScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
      </Route>
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  );
}
