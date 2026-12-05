import type { Zone } from "../../model/zones";

const P = 8.3333; // LED 한 칸(mm)
const f2 = (n: number) => Math.round(n * 100) / 100;

// 창 자리의 LED 칸 범위 → 패드 그림(viewBox 223 × 140)의 사각형. 아주 얇은 사각형은 범위가 거꾸로 되므로 그리지 않는다(null).
export function zoneRect({ cells: [c0, c1, r0, r1] }: Zone) {
  if (c1 < c0 || r1 < r0) return null;
  return {
    x: f2(11.5 + (c0 + 0.5) * P),
    y: f2(3.335 + (r0 + 0.5) * P),
    width: f2((c1 - c0) * P),
    height: f2((r1 - r0) * P),
  };
}
