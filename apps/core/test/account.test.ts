import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Account } from "@cubespace/protocol";
import { createAccount, LOGIN_WAIT_MS } from "../src/account";
import { createApi } from "../src/api";
import { findCodex, openCodex, type Codex } from "../src/codex";
import { createStore, type Store } from "../src/store";
import { codexDouble } from "./codexDouble";
import { anyDir, defaultLibrary, noCloud, noSkills } from "./rig";

const FAKE = fileURLToPath(new URL("./fakeCodex.mjs", import.meta.url));
const LOGIN_URL = "https://example.test/login";
const PLUS = { type: "chatgpt", email: "x@example.test", planType: "plus" };
const OFF: Account = { state: "off", plan: null };
const ON: Account = { state: "on", plan: "plus" };
const WAIT: Account = { state: "wait", plan: null };

// 스냅샷의 계정이 그 상태가 될 때까지 기다린다
const reach = (store: Store, state: Account["state"]) =>
  new Promise<void>((r) => {
    if (store.get().account.state === state) return r();
    const off = store.subscribe((s) => {
      if (s.account.state !== state) return;
      off();
      r();
    });
  });

// 가짜 서버(fakeCodex.mjs)를 자식 프로세스로 띄우는 시험. 진짜 시계로 돌고, 끝에 자식이 끝나기를 기다린다
describe("createAccount(가짜 서버)", () => {
  let dir: string;
  let store: Store;
  const opened: Codex[] = [];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "account-test-"));
    store = createStore();
  });
  afterEach(async () => {
    for (const c of opened.splice(0)) {
      c.kill();
      await c.exited;
    }
    rmSync(dir, { recursive: true, force: true });
  });

  const account = (scn: object) => {
    writeFileSync(join(dir, "scenario.json"), JSON.stringify({ account: null, turns: [], ...scn }));
    return createAccount({
      store,
      open: async () => {
        const c = await openCodex({
          cmd: findCodex({ path: FAKE, platform: process.platform, env: process.env, exists: existsSync }),
          home: dir,
          extra: { FAKE_CODEX: join(dir, "scenario.json"), FAKE_CODEX_LOG: join(dir, "log.jsonl") },
        });
        opened.push(c);
        return c;
      },
    });
  };
  // 가짜 서버가 받은 요청 · 알림
  const sent = () =>
    readFileSync(join(dir, "log.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { method?: string; params?: unknown })
      .filter((l) => l.method !== undefined);
  const allExited = () => Promise.all(opened.map((c) => c.exited));
  const noEmail = () => expect(JSON.stringify(store.get())).not.toContain("example.test");

  it("refresh: 계정이 있으면 on과 요금제, 이메일은 싣지 않고 프로세스를 닫는다", async () => {
    await account({ account: PLUS }).refresh();
    expect(store.get().account).toEqual(ON);
    noEmail();
    expect(sent()).toContainEqual({ method: "account/read", params: { refreshToken: false } });
    await allExited();
    expect(opened).toHaveLength(1);
  });

  it("refresh: 계정이 없으면 off이고 프로세스를 닫는다", async () => {
    store.change((s) => (s.account = ON));
    await account({ account: null }).refresh();
    expect(store.get().account).toEqual(OFF);
    await allExited();
  });

  it("refresh: 읽기가 거절돼도 던지지 않고 off", async () => {
    store.change((s) => (s.account = ON));
    await expect(account({ account: PLUS, fail: ["account/read"] }).refresh()).resolves.toBeUndefined();
    expect(store.get().account).toEqual(OFF);
    noEmail();
    await allExited();
  });

  it("실행 파일이 없으면 refresh는 none, connect는 거절하고 none 그대로", async () => {
    const acc = createAccount({
      store,
      open: () => openCodex({ cmd: { cmd: join(dir, "no-such-codex"), args: [], node: false }, home: dir }),
    });
    await expect(acc.refresh()).resolves.toBeUndefined();
    expect(store.get().account).toEqual({ state: "none", plan: null });
    await expect(acc.connect()).rejects.toThrow("이 PC에 Codex가 없어요");
    expect(store.get().account).toEqual({ state: "none", plan: null });
  });

  it("connect: 주소를 돌려주고 wait, 로그인이 끝나면 on과 요금제이고 프로세스를 닫는다", async () => {
    const acc = account({ login: { ms: 50, success: true } });
    expect(await acc.connect()).toBe(LOGIN_URL);
    expect(store.get().account).toEqual(WAIT);
    expect(sent().map((l) => l.method)).toContain("account/login/start");
    expect(sent()).toContainEqual({ method: "account/login/start", params: { type: "chatgpt" } });
    await reach(store, "on");
    expect(store.get().account).toEqual(ON);
    noEmail();
    await allExited();
  });

  it("connect: 로그인이 실패하면(success: false) off이고 프로세스를 닫는다", async () => {
    const acc = account({ login: { ms: 50, success: false } });
    expect(await acc.connect()).toBe(LOGIN_URL);
    expect(store.get().account).toEqual(WAIT);
    await reach(store, "off");
    await allExited();
  });

  it("connect를 동시에 둘 불러도 login/start는 한 번이고 둘 다 같은 주소", async () => {
    const acc = account({ login: { ms: 60_000, success: true } });
    expect(await Promise.all([acc.connect(), acc.connect()])).toEqual([LOGIN_URL, LOGIN_URL]);
    expect(sent().filter((l) => l.method === "account/login/start")).toHaveLength(1);
    expect(opened).toHaveLength(1);
    expect(store.get().account).toEqual(WAIT);
  });

  it("기다리는 중 disconnect: loginId와 함께 cancel이 가고 off, 프로세스를 닫는다", async () => {
    const acc = account({ login: { ms: 60_000, success: true } });
    await acc.connect();
    await acc.disconnect();
    expect(store.get().account).toEqual(OFF);
    expect(sent()).toContainEqual({ method: "account/login/cancel", params: { loginId: "L1" } });
    await allExited();
  });

  it("on에서 disconnect: account/logout이 가고 off", async () => {
    const acc = account({ account: PLUS });
    await acc.refresh();
    expect(store.get().account).toEqual(ON);
    await acc.disconnect();
    expect(store.get().account).toEqual(OFF);
    expect(sent().map((l) => l.method)).toContain("account/logout");
    await allExited();
    expect(opened).toHaveLength(2);
  });

  it("받은 주소가 https가 아니면 거절하고 off, 프로세스를 닫는다", async () => {
    const acc = account({ login: { ms: 60_000, success: true, authUrl: "file:///x" } });
    await expect(acc.connect()).rejects.toThrow("연결 주소가 올바르지 않아요");
    expect(store.get().account).toEqual(OFF);
    await allExited();
  });
});

// 타이머가 걸린 시험은 프로세스 없는 대역과 가짜 시계로 한다
describe("createAccount(대역 · 가짜 시계)", () => {
  type Script = Parameters<typeof codexDouble>[0];
  type Double = ReturnType<typeof codexDouble>;
  let store: Store;

  beforeEach(() => {
    vi.useFakeTimers();
    store = createStore();
  });
  afterEach(() => vi.useRealTimers());

  // open을 부를 때마다 차례로 대역 하나를 만든다
  const opener = (...scripts: Script[]) => {
    const made: Double[] = [];
    const open = () => {
      const d = codexDouble(scripts[made.length]!);
      made.push(d);
      return Promise.resolve(d);
    };
    return { made, open };
  };
  const later = <T>(ms: number, v: T) => new Promise<T>((r) => setTimeout(() => r(v), ms));
  // 로그인 대역: login/start에 주소를 주고 done.ms 뒤 끝 알림을 보낸다(done이 없으면 끝나지 않음). 그 뒤 읽으면 plus
  const login = (done?: { ms: number; success: boolean }): Script & { tools?: Parameters<Script["onCall"]>[2] } => {
    const s: Script & { tools?: Parameters<Script["onCall"]>[2] } = {
      onCall(method, _p, d) {
        s.tools = d;
        if (method === "account/login/start") {
          if (done)
            setTimeout(() => d.note("account/login/completed", { success: done.success, loginId: "L1" }), done.ms);
          return { type: "chatgpt", authUrl: LOGIN_URL, loginId: "L1" };
        }
        if (method === "account/read") return { account: PLUS, requiresOpenaiAuth: true };
        return {};
      },
    };
    return s;
  };

  it("처음 refresh가 늦게 끝나도 그사이 끝난 로그인(on)을 off로 되돌리지 않는다", async () => {
    const { open, made } = opener(
      { onCall: (m) => (m === "account/read" ? later(5_000, { account: null, requiresOpenaiAuth: true }) : {}) },
      login({ ms: 1_000, success: true }),
    );
    const acc = createAccount({ store, open });
    const first = acc.refresh();
    const url = acc.connect();
    await vi.advanceTimersByTimeAsync(10_000);
    await first;
    expect(await url).toBe(LOGIN_URL);
    expect(store.get().account).toEqual(ON);
    expect(made.map((d) => d.closed)).toEqual([true, true]);
  });

  it("기다리는 중의 refresh는 프로세스를 띄우지 않고 wait를 그대로 둔다", async () => {
    const { open, made } = opener(login());
    const acc = createAccount({ store, open });
    await acc.connect();
    await acc.refresh();
    expect(store.get().account).toEqual(WAIT);
    expect(made).toHaveLength(1);
  });

  it("그만둔 뒤에 온 account/login/completed는 무시한다", async () => {
    const s = login();
    const { open, made } = opener(s);
    const acc = createAccount({ store, open });
    await acc.connect();
    const stop = acc.disconnect();
    s.tools!.note("account/login/completed", { success: true, loginId: "L1" });
    await stop;
    await vi.advanceTimersByTimeAsync(0);
    expect(store.get().account).toEqual(OFF);
    expect(made[0]!.calls.map((c) => c.method)).toEqual(["account/login/start", "account/login/cancel"]);
  });

  it("10분 기다려도 끝나지 않으면 cancel을 보내고 off, 프로세스를 닫는다", async () => {
    const { open, made } = opener(login());
    const acc = createAccount({ store, open });
    await acc.connect();
    await vi.advanceTimersByTimeAsync(LOGIN_WAIT_MS - 1);
    expect(store.get().account).toEqual(WAIT);
    expect(made[0]!.closed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.get().account).toEqual(OFF);
    expect(made[0]!.calls).toContainEqual({ method: "account/login/cancel", params: { loginId: "L1" } });
    expect(made[0]!.closed).toBe(true);
    expect(LOGIN_WAIT_MS).toBe(600_000);
  });

  it("기다리는 중 Codex가 스스로 꺼지면 off", async () => {
    const s = login();
    const { open } = opener(s);
    const acc = createAccount({ store, open });
    await acc.connect();
    s.tools!.die();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.get().account).toEqual(OFF);
  });

  it("stop은 띄워 둔 프로세스를 바로 죽인다(로그인 기다림 · 도는 refresh)", async () => {
    const a = opener(login());
    const waiting = createAccount({ store, open: a.open });
    await waiting.connect();
    const b = opener({ onCall: () => new Promise(() => {}) });
    const reading = createAccount({ store: createStore(), open: b.open });
    void reading.refresh();
    await vi.advanceTimersByTimeAsync(0);
    const kills = [vi.spyOn(a.made[0]!, "kill"), vi.spyOn(b.made[0]!, "kill")];
    waiting.stop();
    reading.stop();
    for (const k of kills) expect(k).toHaveBeenCalledOnce();
  });
});

describe("화면 API", () => {
  it("connectAccount · disconnectAccount는 Side의 account로 간다", async () => {
    const got: string[] = [];
    const api = createApi(createStore(), {
      discovered: () => [],
      rescan: () => false,
      tryPair() {},
      find: () => false,
      command() {},
      skills: noSkills,
      account: {
        connect: () => (got.push("connect"), Promise.resolve(LOGIN_URL)),
        disconnect: () => (got.push("disconnect"), Promise.resolve()),
      },
      isDir: anyDir,
      cloud: noCloud,
      library: defaultLibrary,
    });
    expect(await api.connectAccount()).toBe(LOGIN_URL);
    await api.disconnectAccount();
    expect(got).toEqual(["connect", "disconnect"]);
  });
});
