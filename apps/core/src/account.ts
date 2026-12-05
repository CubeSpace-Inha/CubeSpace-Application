import type { Account } from "@cubespace/protocol";
import { CodexMissing, type Codex } from "./codex";
import type { Store } from "./store";

// ChatGPT 계정 연결. 로그인 · 토큰 보관은 Codex가 맡고, core는 상태와 요금제만 스냅샷에 싣는다(이메일은 싣지 않는다).
// 일(읽기 · 연결 · 끊기 · 로그인 끝 처리)은 한 줄로 세워 앞의 일이 끝난 뒤 다음 일을 한다.
// 로그인 하나에 Codex 프로세스 하나를 띄워 두고, 끝나거나 그만두면 닫는다.

export const LOGIN_WAIT_MS = 600_000; // 로그인을 기다리는 한도(10분)

type ReadResult = { account: { type?: unknown; planType?: unknown } | null };
type LoginStart = { authUrl?: unknown; loginId?: unknown };
type Login = { n: number; codex: Codex; id: unknown; url: string; timer: ReturnType<typeof setTimeout> };

const OFF: Account = { state: "off", plan: null };

const accountOf = (r: ReadResult): Account =>
  r.account
    ? {
        state: "on",
        plan: r.account.type === "chatgpt" && typeof r.account.planType === "string" ? r.account.planType : null,
      }
    : OFF;

const isHttps = (u: unknown) => {
  try {
    return typeof u === "string" && new URL(u).protocol === "https:";
  } catch {
    return false;
  }
};

export function createAccount(o: { store: Store; open: () => Promise<Codex> }) {
  const set = (a: Account) => o.store.change((s) => (s.account = { ...a }));
  const live = new Set<Codex>(); // 띄워 둔 프로세스(stop이 죽인다)
  let chain: Promise<unknown> = Promise.resolve();
  let seq = 0;
  let login: Login | null = null; // 기다리는 로그인

  function run<T>(job: () => Promise<T>): Promise<T> {
    const p = chain.then(job);
    chain = p.catch(() => {});
    return p;
  }

  async function start(): Promise<Codex> {
    try {
      const c = await o.open();
      live.add(c);
      void c.exited.then(() => live.delete(c));
      return c;
    } catch (e) {
      if (e instanceof CodexMissing) set({ state: "none", plan: null });
      throw e;
    }
  }

  // 지금 로그인이 n번이면 기다림을 거두고 돌려준다. 그 뒤 이 로그인의 알림 · 타이머는 버려진다
  function take(n: number): Login | null {
    if (login?.n !== n) return null;
    const l = login;
    login = null;
    clearTimeout(l.timer);
    return l;
  }

  // 기다림을 접는다(그만두기 · 10분 · 프로세스가 꺼짐)
  async function drop(n: number) {
    const l = take(n);
    if (!l) return;
    set(OFF);
    await l.codex.call("account/login/cancel", { loginId: l.id }).catch(() => {});
    l.codex.close();
  }

  async function completed(n: number, success: boolean) {
    const l = take(n);
    if (!l) return;
    if (!success) set(OFF);
    else
      try {
        set(accountOf(await l.codex.call<ReadResult>("account/read", { refreshToken: false })));
      } catch {
        set({ state: "on", plan: null }); // 로그인은 끝났다고 왔으니 요금제만 모른다
      }
    l.codex.close();
  }

  return {
    refresh: () =>
      run(async () => {
        if (login) return; // 기다리는 로그인의 끝을 따른다
        let codex: Codex;
        try {
          codex = await start();
        } catch (e) {
          if (!(e instanceof CodexMissing)) set(OFF);
          return;
        }
        try {
          set(accountOf(await codex.call<ReadResult>("account/read", { refreshToken: false })));
        } catch {
          set(OFF);
        } finally {
          codex.close();
        }
      }),

    connect: () =>
      run(async () => {
        if (login) return login.url;
        const n = ++seq;
        let codex: Codex;
        try {
          codex = await start();
        } catch (e) {
          if (!(e instanceof CodexMissing)) set(OFF);
          throw e;
        }
        // 끝 알림은 줄에 세워, 이 일이 login을 정한 뒤에 처리된다
        codex.onNote((method, params) => {
          if (method !== "account/login/completed") return;
          const success = (params as { success?: unknown } | null)?.success === true;
          void run(() => completed(n, success));
        });
        let r: LoginStart;
        try {
          r = await codex.call<LoginStart>("account/login/start", { type: "chatgpt" });
          if (!isHttps(r.authUrl)) throw new Error("연결 주소가 올바르지 않아요");
        } catch (e) {
          codex.close();
          set(OFF);
          throw e;
        }
        const url = r.authUrl as string;
        login = { n, codex, id: r.loginId, url, timer: setTimeout(() => void run(() => drop(n)), LOGIN_WAIT_MS) };
        void codex.exited.then(() => run(() => drop(n)));
        set({ state: "wait", plan: null });
        return url;
      }),

    disconnect: () =>
      run(async () => {
        if (login) return drop(login.n);
        if (o.store.get().account.state !== "on") return;
        const codex = await start();
        try {
          await codex.call("account/logout");
          set(OFF);
        } finally {
          codex.close();
        }
      }),

    // core를 끝낼 때: 띄워 둔 프로세스를 바로 죽인다
    stop() {
      for (const c of live) c.kill();
    },
  };
}
