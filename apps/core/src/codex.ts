import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { win32 } from "node:path";
import { createInterface } from "node:readline";

// Codex 서버 모드(`codex app-server`) 프로세스 하나와 stdio로 한 줄에 JSON 하나씩 주고받는다(JSON-RPC 모양, codex-cli 0.172.0).
// 계정 로그인과 AI 실행이 이것을 쓴다.

export type CodexCmd = { cmd: string; args: string[]; node: boolean }; // node = JS 파일을 이 프로세스의 실행 파일로 돌린다

export type Codex = {
  call<T>(method: string, params?: unknown, ms?: number): Promise<T>; // 오류 답 · 한도 · 닫힘이면 거절
  onNote(fn: (method: string, params: unknown) => void): () => void;
  close(): void; // 여러 번 불러도 된다. stdin을 닫고 2초 뒤에도 살아 있으면 죽인다
  kill(): void; // 바로 죽인다(core를 끝낼 때)
  readonly exited: Promise<void>; // 프로세스가 끝나면 풀린다(스스로 죽은 것 포함)
};

export class CodexMissing extends Error {} // 실행 파일을 못 띄움(ENOENT 등)

export const CODEX_CALL_MS = 15_000; // Codex 요청 하나의 답을 기다리는 한도
const CLOSE_KILL_MS = 2_000;
const CLIENT_INFO = { name: "cube-space", title: "CUBE SPACE", version: "0.1.0" };
// 서버가 묻는 것 가운데 거절로 답하는 승인. 그 밖의 서버 요청은 모른다고 답한다
const DECLINE = new Set(["item/commandExecution/requestApproval", "item/fileChange/requestApproval"]);
// 자식에게 물려주는 환경 변수는 이것뿐이다(키 · 토큰이 든 부모 환경을 통째로 주지 않는다)
const PASS = [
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

export function findCodex(o: {
  path?: string;
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  exists(p: string): boolean;
}): CodexCmd {
  if (o.path)
    return /\.[cm]?js$/i.test(o.path)
      ? { cmd: process.execPath, args: [o.path], node: true }
      : { cmd: o.path, args: [], node: false };
  if (o.platform === "win32") {
    // shell 없이는 .cmd를 띄울 수 없어, npm이 깐 codex.cmd 대신 그 옆의 JS 입구를 node로 돌린다
    for (const dir of (o.env.PATH ?? o.env.Path ?? "").split(";").filter(Boolean)) {
      const exe = win32.join(dir, "codex.exe");
      if (o.exists(exe)) return { cmd: exe, args: [], node: false };
      const js = win32.join(dir, "node_modules", "@openai", "codex", "bin", "codex.js");
      if (o.exists(win32.join(dir, "codex.cmd")) && o.exists(js))
        return { cmd: process.execPath, args: [js], node: true };
    }
  }
  return { cmd: "codex", args: [], node: false };
}

export function codexEnv(
  cmd: CodexCmd,
  home: string,
  parent: Record<string, string | undefined>,
  extra?: Record<string, string>,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of PASS) {
    const v = parent[k];
    if (v !== undefined) env[k] = v;
  }
  Object.assign(env, extra, { CODEX_HOME: home });
  // 앱의 core는 Electron 실행 파일을 Node로 돌린 것이라, 같은 실행 파일로 JS를 돌리려면 이 변수가 있어야 한다
  if (cmd.node) env.ELECTRON_RUN_AS_NODE = "1";
  return env;
}

// 강제로 끝낼 때 부를 명령. win32에서 npm 입구(codex.js)를 node로 돌리면 진짜 서버는 그 자식이라 입구만 죽이면 서버가 남아,
// 프로세스 나무째 끝낸다. null = 그 프로세스에 SIGKILL
export function killCommand(
  platform: NodeJS.Platform,
  pid: number | undefined,
): { cmd: string; args: string[] } | null {
  return platform === "win32" && pid !== undefined
    ? { cmd: "taskkill", args: ["/PID", String(pid), "/T", "/F"] }
    : null;
}

function forceKill(child: ChildProcess) {
  // 끝난 자식의 번호는 다른 프로세스가 받았을 수 있다
  if (child.exitCode !== null || child.signalCode !== null) return;
  const k = killCommand(process.platform, child.pid);
  if (!k) return void child.kill("SIGKILL");
  // shell 없이 끝날 때까지 기다린다(core가 바로 끝나도 나무가 남지 않게). 실패는 버린다
  spawnSync(k.cmd, k.args, { stdio: "ignore", windowsHide: true, timeout: 5_000 });
}

// 띄운 때부터 끝날 때까지의 모든 자식. 계정 · 실행기가 아직 손에 쥐지 못한 초기화 중의 자식도 core를 끝낼 때 죽이려고 둔다
const spawned = new Set<ChildProcess>();

// core를 끝낼 때: 살아 있는 자식을 모두 바로 강제로 끝낸다(이 뒤 process.exit라 기다리지 않는다)
export function killAllCodex(): void {
  for (const child of spawned) forceKill(child);
}

type Msg = { id?: unknown; method?: unknown; params?: unknown; result?: unknown; error?: { message?: unknown } | null };

// 자식 프로세스에 요청 · 답 · 알림의 짝을 잇는다. 죽은 자식에 쓰다 난 오류(EPIPE 등)로 core가 멈추지 않게 오류를 모두 받는다
function wire(child: ChildProcess) {
  const stdin = child.stdin!;
  let seq = 0;
  let over = false; // 닫았거나 끝남: 새 요청은 바로 거절하고 받은 줄은 버린다
  let killTimer: ReturnType<typeof setTimeout> | undefined;
  const waiting = new Map<
    number,
    { ok(v: unknown): void; fail(e: Error): void; timer: ReturnType<typeof setTimeout> }
  >();
  const listeners = new Set<(method: string, params: unknown) => void>();

  child.on("error", () => {});
  stdin.on("error", () => {});
  const send = (m: object) => {
    if (stdin.writable) stdin.write(JSON.stringify(m) + "\n");
  };
  const end = () => {
    over = true;
    for (const w of waiting.values()) {
      clearTimeout(w.timer);
      w.fail(new Error("Codex가 꺼졌어요"));
    }
    waiting.clear();
  };
  const exited = new Promise<void>((r) =>
    child.once("exit", () => {
      clearTimeout(killTimer);
      end();
      r();
    }),
  );

  const rl = createInterface({ input: child.stdout! });
  rl.on("error", () => {});
  rl.on("line", (line) => {
    if (over) return;
    let m: Msg;
    try {
      m = JSON.parse(line) as Msg;
    } catch {
      return; // JSON이 아닌 줄(경고 글 등)은 건너뛴다
    }
    if (typeof m !== "object" || m === null) return;
    const { id, method } = m;
    if (typeof method === "string" && id !== undefined) {
      if (DECLINE.has(method)) send({ id, result: { decision: "decline" } });
      else send({ id, error: { code: -32601, message: `not supported: ${method}` } });
    } else if (typeof method === "string") {
      // 듣는 함수 하나의 오류가 이 줄 처리 밖으로 새면 core가 죽고 다른 함수도 알림을 못 받는다
      for (const fn of [...listeners])
        try {
          fn(method, m.params);
        } catch {
          // 그 함수의 몫이라 버린다
        }
    } else if (typeof id === "number") {
      const w = waiting.get(id);
      if (!w) return;
      waiting.delete(id);
      clearTimeout(w.timer);
      if (m.error)
        w.fail(new Error(typeof m.error.message === "string" ? m.error.message : "Codex가 요청을 거절했어요"));
      else w.ok(m.result);
    }
  });

  const codex: Codex = {
    call<T>(method: string, params?: unknown, ms = CODEX_CALL_MS) {
      if (over) return Promise.reject(new Error("Codex가 꺼졌어요"));
      const id = ++seq;
      return new Promise<T>((ok, fail) => {
        const timer = setTimeout(() => {
          waiting.delete(id);
          fail(new Error("Codex가 답하지 않아요"));
        }, ms);
        waiting.set(id, { ok: ok as (v: unknown) => void, fail, timer });
        send({ id, method, params });
      });
    },
    onNote(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    close() {
      if (over) return;
      end();
      stdin.end();
      killTimer = setTimeout(() => forceKill(child), CLOSE_KILL_MS);
    },
    kill() {
      end();
      forceKill(child);
    },
    exited,
  };
  return { codex, send };
}

export async function openCodex(o: {
  cmd: CodexCmd;
  home: string;
  extra?: Record<string, string>;
  ms?: number;
  presetCwd?: string; // 프리셋 전용 프로세스의 빈 폴더. environments: []를 받도록 초기화한다
}): Promise<Codex> {
  let child: ChildProcess;
  try {
    child = spawn(o.cmd.cmd, [...o.cmd.args, "app-server"], {
      cwd: o.presetCwd,
      env: codexEnv(o.cmd, o.home, process.env, o.extra),
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
  } catch (e) {
    throw new CodexMissing("이 PC에 Codex가 없어요", { cause: e });
  }
  spawned.add(child);
  child.once("exit", () => spawned.delete(child));
  const { codex, send } = wire(child);
  try {
    await new Promise<void>((ok, fail) => {
      child.once("spawn", ok);
      child.once("error", fail);
    });
  } catch (e) {
    spawned.delete(child); // 띄우지 못한 자식은 끝남 알림이 오지 않을 수 있다
    throw new CodexMissing("이 PC에 Codex가 없어요", { cause: e });
  }
  try {
    await codex.call(
      "initialize",
      { clientInfo: CLIENT_INFO, ...(o.presetCwd && { capabilities: { experimentalApi: true } }) },
      o.ms ?? CODEX_CALL_MS,
    );
  } catch (e) {
    codex.kill();
    await codex.exited;
    throw e;
  }
  send({ method: "initialized" });
  return codex;
}
