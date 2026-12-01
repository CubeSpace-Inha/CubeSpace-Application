import { useLayoutEffect, useRef, type RefObject } from "react";
import { calm, ease } from "../parts/motion";

const f2 = (n: number) => Math.round(n * 100) / 100;

// 고른 것을 나타내는 조각(host의 ::before)이 예전 자리에서 새 자리로 미끄러진다(시안 GLIDE: 0.38초, --eo).
// 고른 것이 바뀌었을 때만 움직인다. 그대로면(스크롤 · 위 칸이 늘어 자리만 바뀐 때) 잰 자리만 새로 둔다.
// 출발은 예전 것의 지금 자리(사라졌으면 마지막으로 잰 자리)다. 같은 묶음이 아니게 된(scope가 바뀐) 때는 움직이지 않는다.
export function useGlide(box: RefObject<HTMLElement | null>, host: string, scope = "", pseudo = "::before") {
  const last = useRef<{ scope: string; el: HTMLElement; r: DOMRect } | null>(null);
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(host);
    const r = el?.getBoundingClientRect();
    const a = last.current;
    last.current = el && r ? { scope, el, r } : null;
    if (!el || !r || !a || a.el === el || a.scope !== scope || !el.animate || calm()) return;
    const was = a.el.isConnected ? a.el.getBoundingClientRect() : a.r;
    const dx = was.left + was.width / 2 - r.left - r.width / 2;
    const dy = was.top + was.height / 2 - r.top - r.height / 2;
    if (Math.abs(dx) + Math.abs(dy) <= 1) return;
    el.animate(
      [
        {
          transform: `translate(${f2(dx)}px, ${f2(dy)}px) scale(${f2(was.width / r.width)}, ${f2(was.height / r.height)})`,
        },
        { transform: "none" },
      ],
      { duration: 380, easing: ease("eo"), pseudoElement: pseudo },
    );
  });
}
