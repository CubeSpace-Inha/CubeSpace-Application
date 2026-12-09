import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { rise } from "./motion";

// 장치와 정보 창 사이에 여유가 있는 쪽으로 꼬리를 놓는다. 겹쳐야 할 만큼 낮은 창에서는 꼬리를 숨긴다.
export function Pop({ anchor, wide = false, children }: { anchor: HTMLElement; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: 0, top: 0, ox: 0, side: "below" });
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
      const h = el.offsetHeight;
      const lo = Math.max(12, hm.left - a.left + 28);
      const hi = Math.min(a.width - 12, hm.right - a.left - 28) - w;
      const left = Math.max(12, Math.min(Math.max(lo, n.left - a.left + n.width / 2 - w / 2), hi));
      const below = n.bottom - a.top + 10;
      const above = n.top - a.top - 10 - h;
      const maxTop = a.height - h - 12;
      const preferAbove = below > maxTop && (above >= 12 || n.top - a.top > a.bottom - n.bottom);
      const top = Math.max(12, Math.min(preferAbove ? above : below, maxTop));
      const side = top >= below ? "below" : top <= above ? "above" : "overlap";
      const ox = Math.max(16, Math.min(w - 16, n.left - a.left + n.width / 2 - left));
      setAt((o) => (o.left === left && o.top === top && o.ox === ox && o.side === side ? o : { left, top, ox, side }));
    };
    place();
    const ro = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    for (const node of [app, home, anchor, el]) ro?.observe(node);
    app.addEventListener("scroll", place, true);
    return () => {
      ro?.disconnect();
      app.removeEventListener("scroll", place, true);
    };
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
      data-side={at.side}
      role="dialog"
      aria-label="장치 정보"
      style={{ left: at.left, top: at.top, "--ox": `${at.ox}px` } as CSSProperties}
    >
      <div className="pop-body">{children}</div>
    </div>,
    app,
  );
}
