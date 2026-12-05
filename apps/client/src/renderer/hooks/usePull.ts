import { useRef, type PointerEvent } from "react";
import { calm } from "../parts/motion";

const f2 = (n: number) => Math.round(n * 100) / 100;
// 시안 SPRING: elastic.out(1, 0.4)를 스물한 점으로 옮긴 것
const SPRING = Array.from({ length: 21 }, (_, i) =>
  i === 20 ? 1 : 2 ** (-i / 2) * Math.sin((i / 20 - 0.1) * Math.PI * 5) + 1,
);

// 끌림(시안 pull): 단추가 가까이 온 마우스 쪽으로 중심에서 거리의 0.3배만큼 따라오고, 떠나면 출렁이며 제자리로 돌아간다(0.45초).
// 움직임 줄이기를 켜면 하지 않는다.
export function usePull() {
  const pull = useRef({ cx: 0, cy: 0, x: 0, y: 0, on: false }); // 다시 그려도(스냅샷은 자주 온다) 끌리던 자리를 잃지 않는다
  return {
    onPointerMove(e: PointerEvent<HTMLButtonElement>) {
      const el = e.currentTarget;
      if (calm() || el.disabled) return;
      const at = pull.current;
      if (!at.on) {
        const r = el.getBoundingClientRect();
        Object.assign(at, { cx: r.left + r.width / 2, cy: r.top + r.height / 2, on: true });
      }
      at.x = (e.clientX - at.cx) * 0.3;
      at.y = (e.clientY - at.cy) * 0.3;
      el.style.translate = `${f2(at.x)}px ${f2(at.y)}px`;
    },
    onPointerLeave(e: PointerEvent<HTMLButtonElement>) {
      const el = e.currentTarget;
      const at = pull.current;
      if (!at.on) return;
      const { x, y } = at;
      at.on = false;
      el.style.translate = "";
      el.animate?.(
        SPRING.map((k) => ({ translate: `${f2(x * (1 - k))}px ${f2(y * (1 - k))}px` })),
        450,
      );
    },
  };
}
