import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CodexMissing, codexEnv, findCodex, killAllCodex, killCommand, openCodex, type Codex } from "../src/codex";
import { codexDouble } from "./codexDouble";

const FAKE = fileURLToPath(new URL("./fakeCodex.mjs", import.meta.url));

describe("findCodex", () => {
  const none = () => false;

  it("JS 파일 경로는 이 실행 파일로 돌리고, 그 밖의 경로는 그대로 쓴다", () => {
    for (const path of ["/x/fake.mjs", "/x/fake.cjs", "/x/fake.js"])
      expect(findCodex({ path, platform: "darwin", env: {}, exists: none })).toEqual({
        cmd: process.execPath,
        args: [path],
        node: true,
      });
    expect(findCodex({ path: "/opt/bin/codex", platform: "linux", env: {}, exists: none })).toEqual({
      cmd: "/opt/bin/codex",
      args: [],
      node: false,
    });
  });

  it("posix에서 경로가 없으면 PATH의 codex를 그대로 부른다", () => {
    expect(findCodex({ platform: "darwin", env: { PATH: "/usr/bin:/opt/bin" }, exists: () => true })).toEqual({
      cmd: "codex",
      args: [],
      node: false,
    });
  });

  it("win32는 PATH 폴더의 codex.exe 전체 경로를 쓴다", () => {
    const exe = "C:\\Tools\\codex.exe";
    expect(findCodex({ platform: "win32", env: { Path: "C:\\Windows;C:\\Tools" }, exists: (p) => p === exe })).toEqual({
      cmd: exe,
      args: [],
      node: false,
    });
  });

  it("win32에서 npm이 깐 codex.cmd만 있으면 그 옆 codex.js를 node로 돌린다(공백이 든 폴더)", () => {
    const dir = "C:\\Users\\Kim Lee\\AppData\\Roaming\\npm";
    const js = `${dir}\\node_modules\\@openai\\codex\\bin\\codex.js`;
    const files = new Set([`${dir}\\codex.cmd`, js]);
    expect(findCodex({ platform: "win32", env: { PATH: `C:\\Windows;${dir}` }, exists: (p) => files.has(p) })).toEqual({
      cmd: process.execPath,
      args: [js],
      node: true,
    });
  });

  it("win32에 아무것도 없으면 codex", () => {
    expect(findCodex({ platform: "win32", env: { PATH: "C:\\Windows;C:\\Tools" }, exists: none })).toEqual({
      cmd: "codex",
      args: [],
      node: false,
    });
  });
});

describe("killCommand", () => {
  it("win32는 shell 없이 taskkill로 프로세스 나무째 끝내고, 그 밖은 null(신호)이다", () => {
    expect(killCommand("win32", 4242)).toEqual({ cmd: "taskkill", args: ["/PID", "4242", "/T", "/F"] });
    expect(killCommand("darwin", 4242)).toBeNull();
    expect(killCommand("linux", 4242)).toBeNull();
    // 띄우지 못한 자식은 번호가 없다
    expect(killCommand("win32", undefined)).toBeNull();
  });
});

describe("codexEnv", () => {
  const PASSED = [
    "PATH",
    "Path",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "SystemRoot",
    "windir",
    "TEMP",
    "TMP",
    "TMPDIR",
    "LANG",
    "LC_ALL",
    "HTTPS_PROXY",
    "HTTP_PROXY",
    "NO_PROXY",
    "https_proxy",
    "http_proxy",
    "no_proxy",
  ];
  const parent = {
    ...Object.fromEntries(PASSED.map((k) => [k, `v-${k}`])),
    SECRET_SENTINEL: "invented",
    ANTHROPIC_API_KEY: "invented",
    ELECTRON_RUN_AS_NODE: "1",
  };
  const exe = { cmd: "codex", args: [], node: false };
  const js = { cmd: process.execPath, args: ["/x/codex.js"], node: true };

  it("node가 아닌 실행에는 목록의 이름과 CODEX_HOME만 간다", () => {
    const env = codexEnv(exe, "/data/codex-home", parent);
    expect(Object.keys(env).sort()).toEqual([...PASSED, "CODEX_HOME"].sort());
    expect(env.PATH).toBe("v-PATH");
    expect(env.https_proxy).toBe("v-https_proxy");
    for (const k of ["SECRET_SENTINEL", "ANTHROPIC_API_KEY", "ELECTRON_RUN_AS_NODE"]) expect(env).not.toHaveProperty(k);
  });

  it("node 실행에는 ELECTRON_RUN_AS_NODE만 더한다", () => {
    const env = codexEnv(js, "/data/codex-home", parent);
    expect(Object.keys(env).sort()).toEqual([...PASSED, "CODEX_HOME", "ELECTRON_RUN_AS_NODE"].sort());
    expect(env.ELECTRON_RUN_AS_NODE).toBe("1");
    expect(env).not.toHaveProperty("SECRET_SENTINEL");
    expect(env).not.toHaveProperty("ANTHROPIC_API_KEY");
  });

  it("CODEX_HOME은 부모나 extra에 있어도 늘 준 폴더다", () => {
    expect(
      codexEnv(exe, "/data/codex-home", { CODEX_HOME: "/theirs" }, { CODEX_HOME: "/x", FAKE_CODEX: "/s.json" }),
    ).toEqual({ CODEX_HOME: "/data/codex-home", FAKE_CODEX: "/s.json" });
  });
});

// 가짜 서버(fakeCodex.mjs)를 자식 프로세스로 띄우는 시험. 진짜 시계로 돌고, 끝에 자식이 끝나기를 기다린다
describe("openCodex", () => {
  let dir: string;
  let home: string;
  const opened: Codex[] = [];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "codex-test-"));
    home = join(dir, "codex-home");
  });
  afterEach(async () => {
    for (const c of opened.splice(0)) {
      c.kill();
      await c.exited;
    }
    rmSync(dir, { recursive: true, force: true });
  });

  const scenario = (scn: object) => {
    writeFileSync(join(dir, "scenario.json"), JSON.stringify({ account: null, turns: [], ...scn }));
    return {
      cmd: findCodex({ path: FAKE, platform: process.platform, env: process.env, exists: existsSync }),
      home,
      extra: { FAKE_CODEX: join(dir, "scenario.json"), FAKE_CODEX_LOG: join(dir, "log.jsonl") },
    };
  };
  const open = async (scn: object) => {
    const c = await openCodex(scenario(scn));
    opened.push(c);
    return c;
  };
  const log = (): Record<string, unknown>[] =>
    readFileSync(join(dir, "log.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  // 턴 하나를 돌리고 turn/completed까지 온 알림 이름을 모은다
  const runTurn = async (c: Codex, threadId: string) => {
    const got: string[] = [];
    const done = new Promise<void>((r) => {
      const off = c.onNote((m) => {
        got.push(m);
        if (m !== "turn/completed") return;
        off();
        r();
      });
    });
    await c.call("turn/start", { threadId, input: [] });
    await done;
    return got;
  };

  it("account/read 답을 받고, 자식에게는 준 설정 폴더와 목록의 환경만 간다", async () => {
    const account = { type: "chatgpt", email: "x@example.test", planType: "plus" };
    process.env.SECRET_SENTINEL = "invented";
    let c: Codex;
    try {
      c = await open({ account });
    } finally {
      delete process.env.SECRET_SENTINEL;
    }
    expect(await c.call("account/read", { refreshToken: false })).toEqual({ account });

    const [first, ...rest] = log();
    const env = first!.env as { names: string[]; CODEX_HOME: string };
    expect(env.CODEX_HOME).toBe(home);
    expect(env.names).not.toContain("SECRET_SENTINEL");
    expect(env.names).toContain("ELECTRON_RUN_AS_NODE");
    expect(rest.map((l) => l.method)).toEqual(["initialize", "initialized", "account/read"]);
    expect(rest[0]!.params).toEqual({ clientInfo: { name: "cube-space", title: "CUBE SPACE", version: "0.1.0" } });

    c.close();
    await c.exited;
  });

  it("프리셋 전용 프로세스는 실행 환경을 비울 수 있게 초기화한다", async () => {
    const c = await openCodex({ ...scenario({}), presetCwd: dir });
    opened.push(c);
    expect(log()[1]).toMatchObject({ method: "initialize", params: { capabilities: { experimentalApi: true } } });
  });

  it("알림이 onNote로 오고, 돌려받은 함수로 끊으면 더 오지 않는다", async () => {
    const c = await open({
      turns: [
        {
          events: [
            [0, "item/started", { item: { id: "i1", type: "agentMessage" } }],
            [20, "item/completed", { item: { id: "i1", type: "agentMessage", text: "끝" } }],
          ],
          end: "completed",
        },
      ],
    });
    const seen: [string, unknown][] = [];
    const off = c.onNote((m, p) => seen.push([m, p]));
    await c.call("thread/start", {});
    expect(await runTurn(c, "T1")).toEqual(["item/started", "item/completed", "turn/completed"]);
    expect(seen.map(([m]) => m)).toEqual(["item/started", "item/completed", "turn/completed"]);
    expect(seen[1]![1]).toEqual({ item: { id: "i1", type: "agentMessage", text: "끝" } });

    off();
    expect(await runTurn(c, "T1")).toEqual(["turn/completed"]);
    expect(seen).toHaveLength(3);

    c.close();
    await c.exited;
  });

  it("알림 함수 하나가 던져도 다른 함수는 알림을 받고 연결은 계속 답한다", async () => {
    const c = await open({
      turns: [{ events: [[0, "item/started", { item: { id: "i1", type: "agentMessage" } }]], end: "completed" }],
    });
    let thrown = 0;
    c.onNote(() => {
      thrown++;
      throw new Error("듣는 함수의 버그");
    });
    await c.call("thread/start", {});
    expect(await runTurn(c, "T1")).toEqual(["item/started", "turn/completed"]);
    expect(thrown).toBe(2);
    expect(await c.call("account/read", {})).toEqual({ account: null });
    c.close();
    await c.exited;
  });

  it("모르는 메서드는 서버의 오류 글로 거절된다", async () => {
    const c = await open({});
    await expect(c.call("nope/x", {})).rejects.toThrow("unknown method: nope/x");
    c.close();
    await c.exited;
  });

  it("답이 없는 요청은 한도가 지나면 거절되고, 그 뒤에도 쓸 수 있다", async () => {
    const c = await open({ mute: ["model/list"] });
    await expect(c.call("model/list", {}, 50)).rejects.toThrow("Codex가 답하지 않아요");
    expect(await c.call("account/read", {})).toEqual({ account: null });
    c.close();
    await c.exited;
  });

  it("JSON이 아닌 줄은 건너뛴다", async () => {
    const c = await open({ garbage: true });
    expect(await c.call("account/read", {})).toEqual({ account: null });
    c.close();
    await c.exited;
  });

  it("서버가 묻는 승인은 decline으로, 그 밖의 서버 요청은 -32601로 답하고 알림으로 넘기지 않는다", async () => {
    const c = await open({
      turns: [
        {
          events: [
            [0, "item/commandExecution/requestApproval", { itemId: "c1" }],
            [0, "item/fileChange/requestApproval", { itemId: "f1" }],
            [0, "item/other/requestApproval", { itemId: "o1" }],
          ],
          end: "completed",
        },
      ],
    });
    await c.call("thread/start", {});
    expect(await runTurn(c, "T1")).toEqual(["turn/completed"]);

    const replies = log().filter((l) => "reply" in l);
    expect(replies).toEqual([
      { reply: "item/commandExecution/requestApproval", result: { decision: "decline" } },
      { reply: "item/fileChange/requestApproval", result: { decision: "decline" } },
      { reply: "item/other/requestApproval", error: { code: -32601, message: expect.any(String) } },
    ]);
    c.close();
    await c.exited;
  });

  it("close() 뒤 exited가 풀리고, 걸려 있던 call과 그 뒤의 call은 거절된다", async () => {
    const c = await open({ mute: ["model/list"] });
    const pending = expect(c.call("model/list", {})).rejects.toThrow("Codex가 꺼졌어요");
    const t0 = Date.now();
    c.close();
    c.close();
    await pending;
    await c.exited;
    // stdin을 닫아 스스로 끝났다(2초 뒤 죽이기 전)
    expect(Date.now() - t0).toBeLessThan(1500);
    await expect(c.call("account/read", {})).rejects.toThrow("Codex가 꺼졌어요");
  });

  it("kill()도 exited를 풀고 걸려 있던 call을 거절한다", async () => {
    const c = await open({ mute: ["model/list"] });
    const pending = expect(c.call("model/list", {})).rejects.toThrow("Codex가 꺼졌어요");
    c.kill();
    await pending;
    await c.exited;
    await expect(c.call("account/read", {})).rejects.toThrow("Codex가 꺼졌어요");
  });

  it("stdin이 닫혀도 안 죽는 자식은 close() 2초 뒤 죽인다", { timeout: 10_000 }, async () => {
    const c = await open({ linger: true });
    const t0 = Date.now();
    c.close();
    await c.exited;
    const took = Date.now() - t0;
    expect(took).toBeGreaterThanOrEqual(1900);
    // 가짜 서버가 스스로 끝나는 10초보다 한참 앞
    expect(took).toBeLessThan(5000);
  });

  it("요청 도중 프로세스가 죽으면 그 call이 거절되고 exited가 풀린다", async () => {
    const c = await open({ die: { afterTurnStart: 1 } });
    await c.call("thread/start", {});
    await expect(c.call("turn/start", { threadId: "T1", input: [] })).rejects.toThrow("Codex가 꺼졌어요");
    await c.exited;
    await expect(c.call("account/read", {})).rejects.toThrow("Codex가 꺼졌어요");
    // 죽은 자식에 닫기를 불러도 아무 일 없다
    c.close();
    c.kill();
  });

  it("killAllCodex()는 initialize를 기다리는 자식도 바로 죽이고, 그 openCodex는 거절된다", async () => {
    const pending = openCodex(scenario({ mute: ["initialize"] })).catch((e: unknown) => e);
    const t0 = Date.now();
    while (!(existsSync(join(dir, "log.jsonl")) && log().some((l) => l.method === "initialize"))) {
      if (Date.now() - t0 > 3000) throw new Error("가짜 서버가 initialize를 받지 못했어요");
      await new Promise((r) => setTimeout(r, 10));
    }
    const pid = log()[0]!.pid as number;
    killAllCodex();
    expect(await pending).toEqual(new Error("Codex가 꺼졌어요"));
    let code: string | undefined;
    try {
      process.kill(pid, 0);
    } catch (e) {
      code = (e as NodeJS.ErrnoException).code;
    }
    expect(code).toBe("ESRCH");
    // 끝난 자식은 목록에서 빠져, 다시 불러도 아무 일 없다
    killAllCodex();
  });

  it("없는 실행 파일은 CodexMissing으로 거절한다", async () => {
    await expect(
      openCodex({ cmd: { cmd: join(dir, "no-such-codex"), args: [], node: false }, home }),
    ).rejects.toBeInstanceOf(CodexMissing);
  });

  it("initialize에 답이 없으면 거절하고 자식이 남지 않는다", async () => {
    await expect(openCodex({ ...scenario({ mute: ["initialize"] }), ms: 1000 })).rejects.toThrow(
      "Codex가 답하지 않아요",
    );
    const [first, second] = log();
    expect(second).toMatchObject({ method: "initialize" });
    let code: string | undefined;
    try {
      process.kill(first!.pid as number, 0);
    } catch (e) {
      code = (e as NodeJS.ErrnoException).code;
    }
    expect(code).toBe("ESRCH");
  });
});

// 프로세스 없는 대역이 진짜와 같은 규칙으로 거절하는지(가짜 타이머)
describe("codexDouble", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("onCall의 값이 답, 던지면 거절이고 부른 것을 모두 적는다", async () => {
    const c = codexDouble({
      onCall(method, params, d) {
        if (method === "nope") throw new Error("unknown method: nope");
        d.note("item/started", { n: 1 });
        return { echo: params };
      },
    });
    const notes: string[] = [];
    const off = c.onNote((m) => notes.push(m));
    expect(await c.call("a", { x: 1 })).toEqual({ echo: { x: 1 } });
    await expect(c.call("nope")).rejects.toThrow("unknown method: nope");
    off();
    await c.call("b");
    expect(notes).toEqual(["item/started"]);
    expect(c.calls).toEqual([
      { method: "a", params: { x: 1 } },
      { method: "nope", params: undefined },
      { method: "b", params: undefined },
    ]);
  });

  it("답이 없으면 15초 뒤 거절한다", async () => {
    vi.useFakeTimers();
    const c = codexDouble({ onCall: () => new Promise(() => {}) });
    const late = expect(c.call("turn/start")).rejects.toThrow("Codex가 답하지 않아요");
    const short = expect(c.call("model/list", {}, 50)).rejects.toThrow("Codex가 답하지 않아요");
    await vi.advanceTimersByTimeAsync(50);
    await short;
    await vi.advanceTimersByTimeAsync(14_950);
    await late;
  });

  it("die()는 걸린 call을 거절하고 exited를 푼다. close() · kill()은 closed를 세운다", async () => {
    let die = () => {};
    const c = codexDouble({
      onCall(_m, _p, d) {
        die = d.die;
        return new Promise(() => {});
      },
    });
    const pending = expect(c.call("turn/start")).rejects.toThrow("Codex가 꺼졌어요");
    die();
    await pending;
    await c.exited;
    expect(c.closed).toBe(false);
    await expect(c.call("account/read")).rejects.toThrow("Codex가 꺼졌어요");
    expect(c.calls.map((x) => x.method)).toEqual(["turn/start", "account/read"]);

    const d2 = codexDouble({ onCall: () => ({}) });
    d2.close();
    await d2.exited;
    expect(d2.closed).toBe(true);
    const d3 = codexDouble({ onCall: () => ({}) });
    d3.kill();
    await d3.exited;
    expect(d3.closed).toBe(true);
  });
});
