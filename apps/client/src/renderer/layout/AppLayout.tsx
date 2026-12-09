import { Activity, useLayoutEffect, useRef, useState } from "react";
import { LedScreen } from "../screens/LedScreen";
import { Outlet, useLocation, useMatch, useNavigate, useSearchParams } from "react-router";
import type { CubeSpaceApi, Snapshot } from "@cubespace/protocol";
import type { ShellApi } from "../../shell";
import { useSnapshot } from "../hooks/useSnapshot";
import { useToast } from "../hooks/useToast";
import { HwDefs } from "../parts/HwDefs";
import { Toast } from "../parts/Toast";
import { DraftProvider } from "./DraftContext";
import { TopBar } from "./TopBar";
import { NAV } from "./nav";
import { Verdict } from "../screens/now/Verdict";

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
  const { pathname } = useLocation();
  const view = useRef<HTMLElement>(null),
    previous = useRef(pathname);
  useLayoutEffect(() => {
    const from = NAV.findIndex((page) => page.path === previous.current),
      to = NAV.findIndex((page) => page.path === pathname);
    previous.current = pathname;
    if (from === to || from < 0 || to < 0 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const animation = view.current?.animate?.(
      [
        { transform: `translateX(${to > from ? 36 : -36}px)`, opacity: 0.82 },
        { transform: "translateX(0)", opacity: 1 },
      ],
      { duration: 240, easing: "cubic-bezier(.22,1,.36,1)" },
    );
    return () => animation?.cancel();
  }, [pathname]);
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const desk = params.get("view") === "desk";
  const ledActive = !!useMatch("/led");
  const [visitedLed, setVisitedLed] = useState(ledActive);
  if (ledActive && !visitedLed) setVisitedLed(true);
  return (
    <DraftProvider>
      <div className="app current-shell">
        <HwDefs />
        <TopBar>
          {pathname === "/home" && !desk && snapshot && (
            <Verdict snapshot={snapshot} shell={shell} toast={toast.show} />
          )}
        </TopBar>
        <main ref={view} className="view">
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
        <footer className="gallery-foot">
          {snapshot && (
            <button
              type="button"
              title={desk ? "장치 갤러리 보기" : "연결 상태 보기"}
              onClick={() => void navigate(desk ? "/home" : "/home?view=desk")}
            >
              <span
                role="img"
                aria-label={`패드 ${snapshot.pad.session === "up" ? "연결됨" : "연결 끊김"}, 큐브 ${snapshot.cubes.length}개 중 ${snapshot.cubes.filter((c) => snapshot.pad.session === "up" && c.link === "up").length}개 연결`}
                className="connection-indicator"
              >
                {[
                  snapshot.pad.session === "up",
                  ...snapshot.cubes.map((c) => snapshot.pad.session === "up" && c.link === "up"),
                ].map((on, i) => (
                  <i key={i} className={on ? "" : "off"} />
                ))}
              </span>
            </button>
          )}
        </footer>
        {toast.visible && <Toast text={toast.text} leaving={toast.leaving} />}
      </div>
    </DraftProvider>
  );
}
