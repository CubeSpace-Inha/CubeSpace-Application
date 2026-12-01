import { Navigate, Route, Routes } from "react-router";
import type { CubeSpaceApi } from "@cubespace/protocol";
import { AppLayout } from "./layout/AppLayout";
import { NowScreen } from "./screens/NowScreen";
import { PresetsScreen } from "./screens/PresetsScreen";
import { SettingsScreen } from "./screens/SettingsScreen";

// 화면 셋: 지금 · 프리셋 · 설정. 그 밖의 경로는 지금으로 보낸다.
export function App({ api }: { api: CubeSpaceApi }) {
  return (
    <Routes>
      <Route element={<AppLayout api={api} />}>
        <Route path="/home" element={<NowScreen />} />
        <Route path="/presets" element={<PresetsScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
      </Route>
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  );
}
