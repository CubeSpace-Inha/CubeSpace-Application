import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { rise } from "./motion";

// 장치를 누르면 그 아래에 뜨는 창(시안 .pop + placePop()). 앱 틀(.app) 안에 그려 틀 좌표로 놓고, 꼬리(--ox)는 장치를 가리킨다.
// 폭이 바뀌면 다시 놓는다. 뜰 때 줄이 0.08초 뒤부터 0.025초 간격으로 올라온다.
export function Pop({ anchor, wide = false, children }: { anchor: HTMLElement; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: 0, top: 0, ox: 0 });
  const app = anchor.closest<HTMLElement>(".app");

  useLayoutEffect(() => {
    const el = ref.current;
    const home = anchor.closest(".home");
    if (!el || !app || !home) return;
    const place = () => {
      const a = app.getBoundingClientRect();
      const hm = home.getBoundingClientRect();
      const n = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const lo = Math.max(12, hm.left - a.left + 28);
      const hi = Math.min(a.width - 12, hm.right - a.left - 28) - w;
      const left = Math.max(12, Math.min(Math.max(lo, n.left - a.left + n.width / 2 - w / 2), hi));
      const next = { left, top: n.bottom - a.top + 10, ox: n.left - a.left + n.width / 2 - left };
      setAt((o) => (o.left === next.left && o.top === next.top && o.ox === next.ox ? o : next));
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(place);
    ro.observe(app);
    return () => ro.disconnect();
  }, [anchor, app]);

  useEffect(() => {
    const el = ref.current;
    if (el) rise(el.querySelectorAll(".mrow, .wrow, .facts > *, .acts"), 80, 25);
  }, []);

  if (!app) return null;
  return createPortal(
    <div
      ref={ref}
      className={wide ? "pop wide" : "pop"}
      role="dialog"
      aria-label="장치 정보"
      style={{ left: at.left, top: at.top, "--ox": `${at.ox}px` } as CSSProperties}
    >
      {children}
    </div>,
    app,
  );
}
