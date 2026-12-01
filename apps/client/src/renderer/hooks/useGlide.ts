import { useLayoutEffect, useRef, type RefObject } from "react";
import { calm, ease } from "../parts/motion";

const f2 = (n: number) => Math.round(n * 100) / 100;

// 고른 것을 나타내는 조각(host의 ::before)이 예전 자리에서 새 자리로 미끄러진다(시안 GLIDE: 0.38초, --eo).
// 그릴 때마다 자리를 재어 지난번과 다르면 그 차이만큼 되돌려 놓고 제자리로 보낸다. 같은 묶음이 아니게 된(scope가 바뀐) 때는 움직이지 않는다.
export function useGlide(box: RefObject<HTMLElement | null>, host: string, scope = "", pseudo = "::before") {
  const last = useRef<{ scope: string; r: DOMRect } | null>(null);
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(host);
    const r = el?.getBoundingClientRect();
    const a = last.current;
    last.current = el && r ? { scope, r } : null;
    if (!el || !r || !a || a.scope !== scope || !el.animate || calm()) return;
    const dx = a.r.left + a.r.width / 2 - r.left - r.width / 2;
    const dy = a.r.top + a.r.height / 2 - r.top - r.height / 2;
    if (Math.abs(dx) + Math.abs(dy) <= 1) return;
    el.animate(
      [
        {
          transform: `translate(${f2(dx)}px, ${f2(dy)}px) scale(${f2(a.r.width / r.width)}, ${f2(a.r.height / r.height)})`,
        },
        { transform: "none" },
      ],
      { duration: 380, easing: ease("eo"), pseudoElement: pseudo },
    );
  });
}
