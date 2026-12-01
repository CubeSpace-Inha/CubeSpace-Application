import { flushSync } from "react-dom";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

// 시안과 같은 키. 고른 적이 없으면 시스템 설정을 따르고, 고르면 그 값을 기억한다.
const KEY = "cs-theme";
const darkQuery = () => window.matchMedia?.("(prefers-color-scheme: dark)");

export function readSaved(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null; // 저장소 없음
  }
}

function subscribeSystem(onChange: () => void) {
  const q = darkQuery();
  q?.addEventListener("change", onChange);
  return () => q?.removeEventListener("change", onChange);
}

export function useTheme() {
  const [saved, setSaved] = useState(readSaved);
  const systemDark = useSyncExternalStore(subscribeSystem, () => darkQuery()?.matches ?? false);
  const theme: Theme = saved ?? (systemDark ? "dark" : "light");

  useEffect(() => {
    if (saved) document.documentElement.dataset.theme = saved;
  }, [saved]);

  const toggle = useCallback(() => {
    const root = document.documentElement;
    const next: Theme = theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // 저장소 없음
    }
    // 예전 화면과 새 화면이 겹쳐 녹는다(시안 fade). 브라우저가 못 하거나 움직임 줄이기를 켰으면 바로 바꾼다
    const apply = () => {
      root.dataset.theme = next;
      flushSync(() => setSaved(next));
    };
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !document.startViewTransition) apply();
    else document.startViewTransition(apply);
  }, [theme]);

  return { theme, toggle };
}
