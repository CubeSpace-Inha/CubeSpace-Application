// 알림 빛: 창 테두리나 패드 둘레를 도는 흰 빛(#87). 칸 글자 m(머리) n o p q(꼬리)는 펌웨어 pad_lines.h와 같다
export const GLOW_MS = 6000; // 새 알림이 도는 시간
export const GLOW_CPS = 28; // 초당 칸 수
export const GLOW_TAIL = { window: 9, pad: 14 }; // 꼬리 길이(칸)
const SHADES = "mnopq";

// 사각형 [r0, c0, r1, c1](양 끝 포함) 둘레를 시계 방향으로 센 칸. 왼쪽 위 모서리가 0번. 한 줄짜리 사각형은 겹치는 칸을 한 번만 센다
export function perimeter([r0, c0, r1, c1]: [number, number, number, number]): [number, number][] {
  const out: [number, number][] = [];
  const seen = new Set<string>();
  const add = (r: number, c: number) => {
    const k = `${r},${c}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push([r, c]);
    }
  };
  for (let c = c0; c <= c1; c++) add(r0, c);
  for (let r = r0 + 1; r <= r1; r++) add(r, c1);
  for (let c = c1 - 1; c >= c0; c--) add(r1, c);
  for (let r = r1 - 1; r > r0; r--) add(r, c0);
  return out;
}

// 둘레 칸 번호 → 칸 글자(빛이 닿지 않으면 null).
// 머리는 head 칸에서 시작해 한 칸씩 앞서 가고, 칸 k의 머리와의 거리 back = (head − k) mod n. back < 1이면 머리, 꼬리 길이 안이면 뒤로 갈수록 어둡다.
// 머리가 둘이면(패드 둘레) 서로 n / 2 떨어져 있고 가장 가까운 머리를 쓴다
export function shadeAt(k: number, n: number, head: number, heads: 1 | 2, tail: number): string | null {
  let back = Infinity;
  for (let j = 0; j < heads; j++) {
    const b = (((head + (j * n) / heads - k) % n) + n) % n;
    if (b < back) back = b;
  }
  if (back >= tail) return null;
  if (back < 1) return SHADES[0]!;
  return SHADES[1 + Math.min(3, Math.floor(((back - 1) / (tail - 1)) * 4))]!;
}

// 머리 위치(칸, 실수). 새 알림(until이 있다)은 GLOW_MS 동안 정수 바퀴가 되게 속도를 맞춰 끝나고, 배지는 GLOW_CPS로 계속 돈다
export function headAt(n: number, now: number, until: number | null): number {
  if (until === null) return Math.floor((now * GLOW_CPS) / 1000) % n;
  const laps = Math.max(1, Math.round((GLOW_MS / 1000) * (GLOW_CPS / n)));
  const cps = (laps * n) / (GLOW_MS / 1000);
  return Math.floor((Math.max(0, now - (until - GLOW_MS)) * cps) / 1000) % n;
}
