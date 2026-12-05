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

// 시작 모습만 주고 끝은 지금 모습에 맡긴다(시안 from). 마우스를 올린 채로 끝나도 튀지 않는다
export function from(el: Element | null, kf: Keyframe, o: KeyframeAnimationOptions = {}): void {
  if (!el?.animate || calm()) return;
  el.animate([{ offset: 0, ...kf }], { duration: 300, easing: ease("p1o"), fill: "backwards", ...o });
}
