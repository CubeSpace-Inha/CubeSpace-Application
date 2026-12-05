import { CODEX_CALL_MS, type Codex } from "../src/codex";

type Tools = { note(method: string, params: unknown): void; die(): void };

// 프로세스 없이 Codex와 같은 모양을 주는 대역. 타이머가 걸린 시험(가짜 시계)은 이것으로 한다.
// onCall이 돌려준 값이 답이고, 던지거나 거절하면 오류 답이다. die()는 프로세스가 스스로 죽은 것과 같다.
// calls에는 부른 것을 모두 적는다(닫힌 뒤에 부른 것도). closed는 close()나 kill()을 불렀으면 참이다.
// 시험은 돌려받은 note · die로 부른 것 밖에서도 알림을 보내거나 죽일 수 있다.
export function codexDouble(script: {
  onCall(method: string, params: unknown, d: Tools): unknown | Promise<unknown>;
}): Codex & Tools & { calls: { method: string; params: unknown }[]; closed: boolean } {
  const listeners = new Set<(method: string, params: unknown) => void>();
  const pending = new Set<(e: Error) => void>();
  let over = false;
  let done = () => {};
  const exited = new Promise<void>((r) => (done = r));

  const end = () => {
    if (over) return;
    over = true;
    for (const stop of [...pending]) stop(new Error("Codex가 꺼졌어요"));
    done();
  };
  const d: Tools = {
    note(method, params) {
      if (!over) for (const fn of [...listeners]) fn(method, params);
    },
    die: end,
  };

  const self = {
    ...d,
    calls: [] as { method: string; params: unknown }[],
    closed: false,
    exited,
    call<T>(method: string, params?: unknown, ms = CODEX_CALL_MS): Promise<T> {
      self.calls.push({ method, params });
      if (over) return Promise.reject(new Error("Codex가 꺼졌어요"));
      return new Promise<T>((ok, fail) => {
        const stop = (e: unknown) => {
          clearTimeout(timer);
          pending.delete(stop);
          fail(e);
        };
        const timer = setTimeout(() => stop(new Error("Codex가 답하지 않아요")), ms);
        pending.add(stop);
        try {
          Promise.resolve(script.onCall(method, params, d)).then((v) => {
            clearTimeout(timer);
            pending.delete(stop);
            ok(v as T);
          }, stop);
        } catch (e) {
          stop(e);
        }
      });
    },
    onNote(fn: (method: string, params: unknown) => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    close() {
      self.closed = true;
      end();
    },
    kill() {
      self.closed = true;
      end();
    },
  };
  return self;
}
