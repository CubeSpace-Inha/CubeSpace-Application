import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

type At = { left: number; top: number; up: boolean; side: boolean; ox: number; oy: number };

// 장치나 프리셋 줄에 마우스를 올리거나 초점이 가면 뜨는 말풍선(시안 showHov()). 보기만 하고 눌러지지 않는다.
// 장치 위쪽에 뜨고(연결 줄 장치와 위가 모자라면 아래), 오른쪽 바의 줄이면 그 왼쪽에 뜬다. 꼬리(--ox / --oy)는 가리키는 곳을 향한다.
export function Hover({ anchor, children }: { anchor: HTMLElement; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<At>({ left: 0, top: 0, up: false, side: false, ox: 0, oy: 0 });
  const app = anchor.closest<HTMLElement>(".app");

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !app) return;
    const a = app.getBoundingClientRect();
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const bar = anchor.closest(".pside");
    let next: At;
    if (bar && getComputedStyle(bar).borderLeftWidth !== "0px") {
      const top = Math.max(58, Math.min(r.top - a.top + r.height / 2 - h / 2, a.height - h - 10));
      const oy = Math.max(14, Math.min(h - 14, r.top - a.top + r.height / 2 - top));
      next = { left: r.left - a.left - w - 12, top, up: false, side: true, ox: 0, oy };
    } else {
      const below = anchor.classList.contains("node") || r.top - a.top - h - 10 < 58;
      const left = Math.max(10, Math.min(r.left - a.left + r.width / 2 - w / 2, a.width - w - 10));
      const ox = Math.max(16, Math.min(w - 16, r.left - a.left + r.width / 2 - left));
      next = { left, top: below ? r.bottom - a.top + 11 : r.top - a.top - h - 12, up: !below, side: false, ox, oy: 0 };
    }
    setAt((o) => (Object.entries(next).every(([k, v]) => o[k as keyof At] === v) ? o : next));
  }, [anchor, app, children]);

  if (!app) return null;
  return createPortal(
    <div
      ref={ref}
      className={`hov${at.up ? " up" : ""}${at.side ? " side" : ""}`}
      role="tooltip"
      style={{ left: at.left, top: at.top, "--ox": `${at.ox}px`, "--oy": `${at.oy}px` } as CSSProperties}
    >
      {children}
    </div>,
    app,
  );
}
