import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { connect, pipePath, type Conn } from "@cubespace/protocol/pipe";
import type { AiRun, ApiMethod, Cube, Snapshot } from "@cubespace/protocol";
import { callTimeout } from "./callTimeout";

// core 연결. 붙어 보고 없으면 core를 띄운다. 끊기면 1 · 2 · 4 …초(최대 30초) 뒤 다시 붙는다.
// core는 client와 따로 산다(client가 죽어도 상태 · 창 배치는 이어진다).

export type CoreOpts = { dataDir: string; devSeed: boolean; resourcesPath?: string; replaceRunning?: boolean };

// 업데이트 뒤에도 같은 설치의 core에 붙되, 개발 세션 또는 다른 사용자의 core와 섞이지 않게 한다.
export function corePipeTag(opts: CoreOpts) {
  return opts.resourcesPath
    ? createHash("sha256").update(opts.dataDir).digest("hex").slice(0, 12)
    : process.env.CUBESPACE_PIPE_TAG;
}

// 설치본은 app.asar 밖의 실행 파일을, 개발 실행은 저장소 안의 빌드 결과를 쓴다.
export function coreArgs(
  appPath: string,
  opts: CoreOpts,
  env: { platform: NodeJS.Platform; exists(p: string): boolean } = { platform: process.platform, exists: existsSync },
) {
  if (opts.resourcesPath) {
    const assets = join(opts.resourcesPath, "cubespace");
    const driver = env.platform === "darwin" ? "MacDriver" : env.platform === "win32" ? "win/WinDriver.exe" : null;
    return [
      join(assets, "core.cjs"),
      "--data",
      opts.dataDir,
      "--pad",
      join(assets, "pad/main.cjs"),
      "--cloud-config",
      join(assets, "cloud-url.txt"),
      ...(driver ? ["--win", join(assets, driver)] : []),
    ];
  }
  const repo = join(appPath, "../..");
  const core = join(repo, "apps/core/dist/core.cjs");
  // 창 프로그램은 OS마다 따로다: Windows는 WinDriver.exe, Mac은 빌드한 MacDriver
  const candidates =
    env.platform === "win32"
      ? ["Release", "Debug"].map((c) => join(repo, `drivers/win-driver/bin/${c}/net8.0-windows/WinDriver.exe`))
      : env.platform === "darwin"
        ? [join(repo, "drivers/mac-driver/bin/MacDriver")]
        : [];
  const win = candidates.find((p) => env.exists(p));
  return [core, "--data", opts.dataDir, ...(opts.devSeed ? ["--dev-seed"] : []), ...(win ? ["--win", win] : [])];
}

// 이 화면이 읽는 AI 작업 칸이 다 있는가(앞선 판의 core는 과정 · 흐름 · 작업 폴더가 없는 작업을 보낸다)
const fullAi = (a: Partial<AiRun>) => Array.isArray(a.stages) && Array.isArray(a.flow) && typeof a.workDir === "string";
const dropAi = (c: Cube): Cube => {
  const x = { ...c };
  delete x.ai;
  return x;
};

// 옛 core의 스냅샷(앱만 새로 바뀌고 core가 아직 옛것으로 돌 때)에 없는 칸을 채운다: 계정은 연결 안 됨, 모니터 작업 영역은 null,
// 창 문제 표지는 null, LED 그림은 없음, 작업 폴더는 빈 글. 칸이 빠진 AI 작업은 AI 창이 그리다 멈추지 않게 버린다
const fromOldCore = (s: Snapshot): Snapshot => ({
  ...s,
  account: s.account ?? { state: "off", plan: null },
  monitor: { ...s.monitor, work: s.monitor.work ?? null },
  winIssue: s.winIssue ?? null,
  led: s.led ?? { scenes: {}, apps: {} },
  ledSync: s.ledSync ?? [],
  settings: { ...s.settings, prefs: { ...s.settings.prefs, workDir: s.settings.prefs.workDir ?? "" } },
  cubes: s.cubes.map((c) => (c.ai && !fullAi(c.ai) ? dropAi(c) : c)),
});

function launchCore(appPath: string, opts: CoreOpts) {
  const args = coreArgs(appPath, opts);
  if (!existsSync(args[0]!)) throw new Error(`core가 빌드되지 않음: ${args[0]} (pnpm build)`);
  // Electron 실행 파일을 Node로 돌린다
  spawn(process.execPath, args, {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", CUBESPACE_PIPE_TAG: corePipeTag(opts) },
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
}

// 설치 프로그램이 파일을 교체한 경우 옛 core가 자식까지 정리한 뒤 새 core를 띄운다.
function stopCore(c: Conn): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("core 종료 응답 없음"));
      c.close();
    }, 5000);
    c.onClose(() => {
      clearTimeout(timer);
      resolve();
    });
    c.send("shutdown", {});
  });
}

export function createCoreClient(appPath: string, opts: CoreOpts, log: (m: string) => void = console.log) {
  let conn: Conn | null = null;
  let last: Snapshot | null = null;
  let backoff = 1000;
  let quitting = false;
  let replaceRunning = opts.replaceRunning;
  let attaching: Promise<void>;
  let retryTimer: NodeJS.Timeout | undefined;
  const listeners = new Set<(s: Snapshot) => void>();
  const downs = new Set<() => void>(); // core 연결이 끊길 때
  let waiters: ((c: Conn) => void)[] = [];

  async function attach() {
    const path = pipePath("core", corePipeTag(opts));
    let c = await connect(path).catch(() => null);
    if (c && replaceRunning) {
      await stopCore(c);
      c = null;
    }
    replaceRunning = false;
    if (!c) {
      if (quitting) return;
      // 없으면 띄우고 5초 동안 붙어 본다
      launchCore(appPath, opts);
      for (let i = 0; ; i++) {
        await new Promise((r) => setTimeout(r, 200));
        try {
          c = await connect(path);
          break;
        } catch (e) {
          if (i >= 25) throw e;
        }
      }
    }
    if (!c) throw new Error("core 연결 실패");
    backoff = 1000;
    conn = c;
    log("core 연결됨");
    c.send("hello", { role: "client" });
    c.onMessage((e) => {
      if (e.type !== "snapshot") return;
      last = fromOldCore(e.payload as Snapshot);
      for (const l of listeners) l(last);
    });
    c.onClose(() => {
      conn = null;
      for (const d of downs) d();
      if (quitting) return;
      log("core 끊김");
      retry();
    });
    for (const w of waiters) w(c);
    waiters = [];
  }

  function retry() {
    if (quitting) return;
    retryTimer = setTimeout(start, backoff);
    backoff = Math.min(backoff * 2, 30_000);
  }

  const ready = () => (conn ? Promise.resolve(conn) : new Promise<Conn>((r) => waiters.push(r)));

  function start() {
    attaching = attach().catch((e: Error) => {
      log(`core 연결 실패: ${e.message}`);
      // 한 번도 붙지 못해도 끊김으로 알린다. 아니면 위젯이 "장치 확인 중"에 머문다
      for (const d of downs) d();
      retry();
    });
  }
  start();

  return {
    // 붙을 때까지 기다렸다가 부른다
    call: async (method: ApiMethod, args: unknown[]) => {
      const r = await (await ready()).request("call", { method, args }, callTimeout(method));
      return method === "getSnapshot" ? fromOldCore(r as Snapshot) : r;
    },
    onSnapshot(fn: (s: Snapshot) => void) {
      listeners.add(fn);
      if (last) fn(last);
      return () => void listeners.delete(fn);
    },
    // core가 꺼지면 마지막 스냅샷이 더 오지 않으므로, 그것에 기대어 띄운 것을 거둘 때 쓴다
    onDown(fn: () => void) {
      downs.add(fn);
      return () => void downs.delete(fn);
    },
    // 위젯 메뉴 "종료": core가 하위 프로그램까지 끈다
    async shutdown() {
      quitting = true;
      clearTimeout(retryTimer);
      await attaching;
      if (conn) await stopCore(conn);
    },
  };
}

export type CoreClient = ReturnType<typeof createCoreClient>;
