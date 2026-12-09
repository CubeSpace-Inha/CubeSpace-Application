import type { CSSProperties, ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { useTheme } from "../hooks/useTheme";
import { NAV } from "./nav";
import { NavIcon } from "./NavIcon";
import "./Gallery.css";

export function TopBar({ children }: { children?: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { theme, toggle } = useTheme();
  const themeLabel = theme === "dark" ? "밝게 보기" : "어둡게 보기";
  const activeIndex = NAV.findIndex((page) => page.path === pathname);

  return (
    <header className="current-nav">
      {children}
      <nav className="current-nav-group" aria-label="화면" style={{ "--route-index": activeIndex } as CSSProperties}>
        <span className="current-nav-indicator" aria-hidden="true" />
        {NAV.map(({ label, icon, path }) => (
          <button
            key={path}
            type="button"
            className="gallery-icon-button"
            aria-label={label}
            aria-current={pathname === path ? "page" : undefined}
            onClick={() => void navigate(path)}
          >
            <NavIcon name={icon} />
          </button>
        ))}
      </nav>
      <button type="button" className="gallery-icon-button" aria-label={themeLabel} title={themeLabel} onClick={toggle}>
        <NavIcon name={theme === "dark" ? "sun" : "moon"} />
      </button>
    </header>
  );
}
