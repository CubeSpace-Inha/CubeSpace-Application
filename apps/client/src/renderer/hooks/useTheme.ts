import { flushSync } from "react-dom";
import { useCallback, useEffect, useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
export type ThemeChoice = "system" | Theme;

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

// 탭 줄의 단추와 설정 화면이 같은 값을 보도록 구독자를 한 곳에 둔다
const listeners = new Set<() => void>();
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  const q = darkQuery();
  q?.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
    q?.removeEventListener("change", onChange);
  };
}

function write(next: ThemeChoice) {
  const root = document.documentElement;
  try {
    if (next === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    // 저장소 없음
  }
  if (next === "system") delete root.dataset.theme;
  else root.dataset.theme = next;
  flushSync(() => listeners.forEach((l) => l()));
}

export function useTheme() {
  const saved = useSyncExternalStore(subscribe, readSaved);
  const systemDark = useSyncExternalStore(subscribe, () => darkQuery()?.matches ?? false);
  const theme: Theme = saved ?? (systemDark ? "dark" : "light");
  const choice: ThemeChoice = saved ?? "system";
  useEffect(() => {
    if (saved) document.documentElement.dataset.theme = saved;
    else delete document.documentElement.dataset.theme;
  }, [saved]);

  // 예전 화면과 새 화면이 겹쳐 녹는다(시안 fade). 브라우저가 못 하거나 움직임 줄이기를 켰으면 바로 바꾼다
  const choose = useCallback((next: ThemeChoice) => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !document.startViewTransition) write(next);
    else document.startViewTransition(() => write(next));
  }, []);
  const toggle = useCallback(() => choose(theme === "dark" ? "light" : "dark"), [choose, theme]);

  return { theme, choice, choose, toggle };
}
