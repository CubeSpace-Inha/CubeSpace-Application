import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const NEAR = 40; // 끝에서 이만큼(px) 안이면 따라간다

// 내용이 늘어도 끝에서 40px 안에 있었다면 맨 아래로 굴린다. 위로 굴려 둔 동안에는 건드리지 않는다.
// 끝인지는 굴릴 때마다(scroll 이벤트) 재 둔다. 내용이 늘어난 뒤에 재면 늘어난 만큼 끝에서 멀어져 보이기 때문
export function useFollowEnd(ref: RefObject<HTMLElement | null>) {
  const pinned = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = () => {
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR;
    };
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }); // 첫 그림에는 아직 요소가 없을 수 있어 매번 다시 건다
  useLayoutEffect(() => {
    const e = ref.current;
    if (e && pinned.current) e.scrollTop = e.scrollHeight;
  });
}
