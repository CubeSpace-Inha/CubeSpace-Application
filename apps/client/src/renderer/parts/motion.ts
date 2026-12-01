// 시안 움직임 도우미: 움직임 줄이기, 가속 곡선, 줄이 차례로 올라오는 것(시안 each / from, 8px 0.3초 --p1o)
export const calm = (): boolean => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const ease = (name: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

export function rise(els: Iterable<Element>, delay = 0, gap = 30): void {
  if (calm()) return;
  let i = 0;
  for (const el of els) {
    if (!el.animate) return;
    el.animate([{ offset: 0, opacity: 0, transform: "translateY(8px)" }], {
      duration: 300,
      easing: ease("p1o"),
      fill: "backwards",
      delay: delay + i++ * gap,
    });
  }
}
