// 연 포트가 패드인지, 살아 있는지 본다(명세 7.4). 큐브도 같은 칩(VID 303a)이라 USB로 꽂혀 있으면 먼저 잡힐 수 있다.
// 순수 함수만 둔다. 시각은 인자로 받는다(벽시계 ms)
export const HELLO_RETRY_MS = 1000;
export const HELLO_WAIT_MS = 2000;
export const FRAME_WAIT_MS = 2000;

export type Verdict = "ok" | "hello" | "notPad" | "stale";
export type SessionEnd = "notPad" | "stale" | "closed";

// check: hello = hello를 다시 보낼 때, notPad = 2 s 안에 H가 없음, stale = H 뒤 F가 2 s 끊김(닫고 다시 연다)
export function createPortWatch(openedAt: number) {
  let hello: number | null = null;
  let asked = openedAt;
  let lastF = openedAt;
  return {
    line(k: string | undefined, now: number) {
      if (k === "H") hello = lastF = now;
      if (k === "F") lastF = now;
    },
    check(now: number): Verdict {
      if (hello === null) {
        if (now - openedAt >= HELLO_WAIT_MS) return "notPad";
        if (now - asked < HELLO_RETRY_MS) return "ok";
        asked = now;
        return "hello";
      }
      return now - lastF >= FRAME_WAIT_MS ? "stale" : "ok";
    },
  };
}

// 앱(core)이 붙어 있는 동안 1 s마다 ping을 보낼 때인지. 앱이 꺼지거나 PC가 잠들면 ping이 끊겨
// 패드가 큐브 인식을 풀고, 큐브는 적외선을 끄고 잠든다(패드만 켜진 채 방전하지 않게)
export const PING_MS = 1000;
export function createPinger() {
  let last = -Infinity;
  return (now: number, appUp: boolean): boolean => {
    if (!appUp || now - last < PING_MS) return false;
    last = now;
    return true;
  };
}

// 다음에 열 포트. 패드가 아니었으면 목록에서 그다음, 패드였던 포트가 끊겼으면 그 포트를 먼저
export function nextPort(list: string[], last: string | null, end: SessionEnd | null): string | undefined {
  const at = last === null ? -1 : list.indexOf(last);
  if (at < 0) return list[0];
  return end === "notPad" ? list[(at + 1) % list.length] : last!;
}
