import type { CSSProperties, ComponentProps } from "react";
import { useNavigate, useLocation, useSearchParams } from "react-router";
import { NavIcon } from "./NavIcon";
import { useTheme } from "../hooks/useTheme";
import "./Gallery.css";
const pages = [
  ["AI 프리셋", "ai", "/presets"],
  ["LED 설정", "led", "/led"],
  ["설정", "settings", "/settings"],
] as const;
export function TopBar() {
  const navigate = useNavigate(),
    { pathname } = useLocation(),
    { theme, toggle } = useTheme();
  const [params] = useSearchParams();
  const home = pathname === "/home" && params.get("view") !== "desk";
  const action = (label: string, icon: ComponentProps<typeof NavIcon>["name"], click: () => void, selected = false) => (
    <button
      key={label}
      type="button"
      className="gallery-icon-button"
      aria-label={label}
      aria-current={selected ? "page" : undefined}
      onClick={click}
    >
      <NavIcon name={icon} />
      <span className="gallery-icon-label" aria-hidden="true">
        {label}
      </span>
    </button>
  );
  const themeAction = action(theme === "dark" ? "밝게 보기" : "어둡게 보기", theme === "dark" ? "sun" : "moon", toggle);
  const links = pages.map(([label, icon, path]) => action(label, icon, () => void navigate(path), path === pathname));
  return (
    <nav className={home ? "gallery-tools" : "current-nav"} aria-label="화면">
      {home ? (
        <>
          <button type="button" className="gallery-add" onClick={() => void navigate("/settings?group=device")}>
            <NavIcon name="plus" />
            장치 추가
          </button>
          {themeAction}
          {links}
        </>
      ) : (
        <>
          {action("홈", "home", () => void navigate("/home"))}
          <div className="current-nav-tools">
            {themeAction}
            <div
              className="current-nav-group"
              style={{ "--route-index": pages.findIndex((p) => p[2] === pathname) } as CSSProperties}
            >
              <span className="current-nav-indicator" />
              {links}
            </div>
          </div>
        </>
      )}
    </nav>
  );
}
