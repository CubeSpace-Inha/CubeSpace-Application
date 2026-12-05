import { useEffect, useRef, useState } from "react";

const SETTLE_MS = 400;

// 스냅샷은 초당 20번까지 온다. 방금 고른 값은 SETTLE_MS 동안 지킨다: 끌고 있는 막대나 방금 누른 스위치가
// 늦게 온 옛 스냅샷 때문에 되돌아가지 않는다. 그 뒤에도 스냅샷과 다르면(거절당했을 때) 스냅샷을 따라간다.
export function useEcho<T>(value: T): [T, (next: T) => void] {
  const [mine, setMine] = useState(value);
  const edited = useRef(-Infinity);
  const [late, tick] = useState(0); // 지킴이 끝난 뒤 한 번 더 견주게 한다
  useEffect(() => {
    if (mine !== value && performance.now() - edited.current > SETTLE_MS) setMine(value);
  }, [mine, value, late]);
  return [
    mine,
    (next) => {
      edited.current = performance.now();
      setMine(next);
      setTimeout(() => tick((n) => n + 1), SETTLE_MS + 50);
    },
  ];
}
