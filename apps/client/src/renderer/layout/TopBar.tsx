import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import type { Snapshot } from "@cubespace/protocol";
import { useTheme } from "../hooks/useTheme";
import { cubeView } from "../model/devices";
import { NAV } from "./nav";
import "./TopBar.css";

// 탭 줄(시안 .tb): 왼쪽 상표, 가운데 탭 셋, 오른쪽 도구. 창 단추는 OS 창 틀이 맡으므로 그리지 않는다.
// 지금이 아닌 화면에서는 작은 연결 표시를 둔다(점 색은 지금 화면의 연결 줄과 같은 cubeView 상태).
export function TopBar({ snapshot }: { snapshot: Snapshot | null }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const tabs = useRef<HTMLElement>(null);
  const was = useRef<DOMRect | null>(null);
  // 고른 탭의 조각만 예전 자리에서 새 자리로 미끄러진다(시안 GLIDE .tabs: 0.38초, --eo). 움직임 줄이기를 켠 사람에게는 움직이지 않는다
  useLayoutEffect(() => {
    const el = tabs.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const a = was.current;
    const r = el?.getBoundingClientRect() ?? null;
    was.current = r;
    if (!el || !r || !a || !el.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const dx = a.left + a.width / 2 - r.left - r.width / 2;
    const dy = a.top + a.height / 2 - r.top - r.height / 2;
    if (Math.abs(dx) + Math.abs(dy) <= 1) return;
    const f2 = (n: number) => Math.round(n * 100) / 100;
    el.animate(
      [
        {
          transform: `translate(${f2(dx)}px, ${f2(dy)}px) scale(${f2(a.width / r.width)}, ${f2(a.height / r.height)})`,
        },
        { transform: "none" },
      ],
      {
        duration: 380,
        easing: getComputedStyle(document.documentElement).getPropertyValue("--eo").trim(),
        pseudoElement: "::before",
      },
    );
  }, [pathname]);
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <div className="tb">
      <div className="brand">
        <svg viewBox="0 0 36 36" aria-hidden="true">
          <defs>
            <linearGradient id="tbLogo" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="s1" />
              <stop offset="1" className="s2" />
            </linearGradient>
          </defs>
          <rect width="36" height="36" rx="8" fill="url(#tbLogo)" style={{ stroke: "var(--hw-rim)" }} />
          <rect x="13" y="13" width="4.4" height="4.4" rx="1" fill="#fff" />
          <rect x="18.6" y="13" width="4.4" height="4.4" rx="1" fill="#fff" />
          <rect x="13" y="18.6" width="4.4" height="4.4" rx="1" fill="#fff" />
          <rect x="18.6" y="18.6" width="4.4" height="4.4" rx="1" fill="#12B5D6" />
        </svg>
        <span>CUBE SPACE</span>
      </div>
      <nav className="tabs" aria-label="화면" ref={tabs}>
        {NAV.map((n) => (
          <button
            key={n.id}
            type="button"
            aria-current={n.path === pathname ? "page" : undefined}
            onClick={() => navigate(n.path)}
          >
            {n.label}
          </button>
        ))}
      </nav>
      <div className="tools">
        {snapshot && pathname !== "/home" && (
          <button type="button" className="mini" aria-label="연결 상태 보기" onClick={() => navigate("/home")}>
            <i className={snapshot.pad.session === "up" ? "p" : "p lost"} />
            {snapshot.cubes.map((c) => {
              const { kind } = cubeView(snapshot, c);
              return <i key={c.slot} className={kind === "ok" ? undefined : kind} />;
            })}
          </button>
        )}
        <button type="button" className="tool" aria-label={dark ? "밝게 보기" : "어둡게 보기"} onClick={toggle}>
          {dark ? (
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24">
              <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
