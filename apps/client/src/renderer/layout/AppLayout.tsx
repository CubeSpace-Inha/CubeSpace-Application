import { Activity, useState } from "react";
import { LedScreen } from "../screens/LedScreen";
import { Outlet, useMatch } from "react-router";
import type { CubeSpaceApi, Snapshot } from "@cubespace/protocol";
import type { ShellApi } from "../../shell";
import { useSnapshot } from "../hooks/useSnapshot";
import { useToast } from "../hooks/useToast";
import { HwDefs } from "../parts/HwDefs";
import { Toast } from "../parts/Toast";
import { DraftProvider } from "./DraftContext";
import { TopBar } from "./TopBar";

// 화면(Outlet)이 받는 것: 상태 한 장 · 조작 API · 알림 글 띄우기
export type LayoutContext = {
  snapshot: Snapshot;
  api: CubeSpaceApi;
  toast: (text: string) => void;
  shell?: ShellApi; // 앱 main이 맡는 일. 없으면 쓰지 못한다
};

// 앱 틀(시안 .app): 위에 탭 줄, 아래에 고른 화면. 알림 글은 창 아래 가운데에 2.6초 뜬다.
export function AppLayout({ api, shell }: { api: CubeSpaceApi; shell?: ShellApi }) {
  const { snapshot, error } = useSnapshot(api);
  const toast = useToast();
  const ledActive = !!useMatch("/led");
  const [visitedLed, setVisitedLed] = useState(ledActive);
  if (ledActive && !visitedLed) setVisitedLed(true);
  return (
    <DraftProvider>
      <div className="app">
        <HwDefs />
        <TopBar snapshot={snapshot} />
        <main className="view">
          {snapshot ? (
            <>
              {visitedLed && (
                <Activity mode={ledActive ? "visible" : "hidden"}>
                  <LedScreen snapshot={snapshot} api={api} />
                </Activity>
              )}
              <Outlet context={{ snapshot, api, toast: toast.show, shell } satisfies LayoutContext} />
            </>
          ) : error ? (
            <p className="fail" role="alert">
              상태를 받지 못했습니다: {error}
            </p>
          ) : (
            <span className="spin" role="status" aria-label="불러오는 중" />
          )}
        </main>
        {toast.visible && <Toast text={toast.text} leaving={toast.leaving} />}
      </div>
    </DraftProvider>
  );
}
