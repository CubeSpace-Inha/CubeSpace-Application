// USB 시리얼 왕복 재기(설정 > 테스트). 번호를 붙인 echo 줄을 보내고, 패드가 같은 번호로 돌려준 P 줄의 시각과 견준다.
// 순수 부분: 시각은 인자로 받는다(ms)
export const ECHO_EVERY_MS = 2000;
const FORGET_MS = 5000; // 이보다 늦은 답은 버린다(줄이 빠졌거나 패드가 다시 켜짐)

export function createEcho() {
  let n = 0;
  let last = -Infinity;
  const sent = new Map<number, number>();
  return {
    // 보낼 때가 됐으면 번호, 아니면 null
    due(now: number): number | null {
      if (now - last < ECHO_EVERY_MS) return null;
      last = now;
      for (const [k, t] of sent) if (now - t > FORGET_MS) sent.delete(k);
      n = (n + 1) % 65536;
      sent.set(n, now);
      return n;
    },
    // 돌아온 번호의 왕복 시간. 모르는 번호면 null
    got(k: number, now: number): number | null {
      const t = sent.get(k);
      if (t === undefined) return null;
      sent.delete(k);
      return now - t;
    },
  };
}
