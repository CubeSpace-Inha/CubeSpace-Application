import { PAD_H, PAD_W, type Xy } from "@cubespace/protocol";

// 화면의 패드 비율 ↔ 패드 mm, 옮기기 솎기. 화면(sim.ts)이 쓰고 시험이 본다.

export const MOVE_MS = 50; // 밀면서 옮길 때 20 Hz

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

// 큐브가 패드 가장자리에 걸치지 않게 시안 toPad처럼 안쪽으로 가둔다
export function toMm(u: number, v: number): Xy {
  return [round2(clamp(u, 0.08, 0.92) * PAD_W), round2(clamp(v, 0.1, 0.9) * PAD_H)];
}

// 앞 호출은 바로, 사이 호출은 마지막 것만 ms 뒤에 부른다(놓은 자리가 빠지지 않게)
export function throttle<A extends unknown[]>(fn: (...a: A) => void, ms: number): (...a: A) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: A | null = null;
  const tick = () => {
    timer = undefined;
    if (!pending) return;
    const a = pending;
    pending = null;
    fn(...a);
    timer = setTimeout(tick, ms);
  };
  return (...a) => {
    if (timer) {
      pending = a;
      return;
    }
    fn(...a);
    timer = setTimeout(tick, ms);
  };
}
