import { useLayoutEffect, useRef, type RefObject } from "react";
import { rise } from "../parts/motion";

// 새로 생긴 줄만 올라온다(시안 FRESH: 8px, 0.3초, 0.03초 간격). 그릴 때마다 지난번에 있던 줄(key)과 견주고,
// scope가 바뀐(다른 프리셋 · 다른 과정을 연) 때는 모두 새것이므로 움직이지 않는다. key는 data-k, 없으면 글자다.
export function useArrive(box: RefObject<HTMLElement | null>, selector: string, scope: string) {
  const had = useRef<{ scope: string; keys: Set<string> } | null>(null);
  useLayoutEffect(() => {
    const els = [...(box.current?.querySelectorAll<HTMLElement>(selector) ?? [])];
    const keys = els.map((el) => el.dataset.k ?? el.textContent ?? "");
    const old = had.current;
    had.current = { scope, keys: new Set(keys) };
    if (!old || old.scope !== scope) return;
    rise(
      els.filter((_, i) => !old.keys.has(keys[i]!)),
      0,
      30,
    );
  });
}
