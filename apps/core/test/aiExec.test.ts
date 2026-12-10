import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_FRAMES,
  draftFromSample,
  runMd,
  type AiFlow,
  type AiRun,
  type LibFrame,
  type Skill,
} from "@cubespace/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openAiArchive } from "../src/aiArchive";
import { attachmentRoots } from "../src/aiFileRecovery";
import { createAiExec, FLOW_MAX, HANDOFF_MAX, STAGE_LIMIT_MS, type AiExec } from "../src/aiExec";
import { CodexMissing, findCodex, openCodex, type Codex } from "../src/codex";
import { attachPersist, DATA_FILE, type Persisted } from "../src/persist";
import { createStore, type Store } from "../src/store";
import { presetTestApi } from "./presetApi";
import { codexDouble } from "./codexDouble";
import { A, B, rig } from "./rig";

// AI 작업을 Codex로 돌리는 실행기와 그 앞의 startAi API 검사

const dirs: string[] = [];
const freshDir = (name: string) => {
  const d = mkdtempSync(join(tmpdir(), `aiexec-${name}-`));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("startAi API", () => {
  let r: Awaited<ReturnType<typeof rig>>;
  let folders: string[];
  beforeEach(async () => {
    vi.useFakeTimers();
    folders = [];
    r = await rig({}, { isDir: (p) => (folders.push(p), p === "/ok") });
    r.store.change((s) => {
      s.cubes[0]!.mode = "ai";
      s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
      s.settings.prefs.workDir = "/ok";
    });
  });
  afterEach(() => vi.useRealTimers());
  const a = () => r.cube(A);

  it("큐브 · 글 · 계정 · 작업 폴더 · 폴더 있음 · 작업 규칙 차례로 거절하고 거절하면 상태가 그대로다", async () => {
    r.store.change((s) => {
      s.account = { state: "none", plan: null };
      s.settings.prefs.workDir = "";
      s.cubes[0]!.mode = "window";
    });
    await expect(r.api.startAi(9 as 0, " ")).rejects.toThrow("슬롯 9에 큐브 없음");
    await expect(r.api.startAi(0, " \n ")).rejects.toThrow("할 일을 적어 주세요");
    await expect(r.api.startAi(0, "일")).rejects.toThrow("이 PC에 Codex가 없어요");
    for (const state of ["off", "wait"] as const) {
      r.store.change((s) => (s.account = { state, plan: null }));
      await expect(r.api.startAi(0, "일")).rejects.toThrow("ChatGPT 계정을 연결해 주세요");
    }
    r.store.change((s) => (s.account = { state: "on", plan: "plus" }));
    await expect(r.api.startAi(0, "일")).rejects.toThrow("작업 폴더를 골라 주세요");
    r.store.change((s) => (s.settings.prefs.workDir = "/gone"));
    await expect(r.api.startAi(0, "일")).rejects.toThrow("작업 폴더를 찾을 수 없어요");
    expect(folders).toEqual(["/gone"]);
    r.store.change((s) => (s.settings.prefs.workDir = "/ok"));
    await expect(r.api.startAi(0, "일")).rejects.toThrow("AI 모드에서만 작업을 시킬 수 있어요");
    expect(a().ai).toBeUndefined();
    r.store.change((s) => (s.cubes[0]!.mode = "ai"));
    await r.api.startAi(0, "일");
    expect(a().ai).toMatchObject({
      phase: "run",
      task: "일",
      usage: "u1",
      stage: "plan",
      name: "웹 앱 개발",
      workDir: "/ok",
    });
  });

  it("패드가 PC와 끊겼으면 거절한다(큐브 자리 · 연결은 끊기기 전 값이 남아 있다)", async () => {
    r.store.change((s) => (s.pad.session = "lost"));
    expect(a()).toMatchObject({ xy: expect.any(Array), link: "up" });
    await expect(r.api.startAi(0, "일")).rejects.toThrow("패드가 연결돼 있지 않아요");
    expect(a().ai).toBeUndefined();
  });

  it("같은 큐브에 둘을 동시에 시키면 하나만 통과한다", async () => {
    const got = await Promise.allSettled([r.api.startAi(0, "첫 일"), r.api.startAi(0, "둘째 일")]);
    expect(got.map((x) => x.status)).toEqual(["fulfilled", "rejected"]);
    expect((got[1] as PromiseRejectedResult).reason).toEqual(new Error("이미 일하는 중이에요"));
    expect(a().ai).toMatchObject({ phase: "run", task: "첫 일" });
  });
});

describe("저장", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("setPrefs({ workDir })가 저장 파일에 남고 다시 켜면 되살아난다. Cube.ai는 저장 파일에 없다", async () => {
    const dir = freshDir("persist");
    const r = await rig();
    attachPersist(r.store, dir);
    r.store.change((s) => {
      s.cubes[0]!.mode = "ai";
      s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
    });
    await r.api.setPrefs({ workDir: "/Users/me/project" });
    await r.api.startAi(0, "일");
    expect(r.cube(A).ai?.phase).toBe("run");
    const saved = JSON.parse(readFileSync(join(dir, DATA_FILE), "utf8")) as Persisted;
    expect(saved.prefs.workDir).toBe("/Users/me/project");
    expect(JSON.stringify(saved)).not.toContain('"ai":');
    expect(JSON.stringify(saved)).not.toContain('"flow":');
    const back = createStore();
    attachPersist(back, dir);
    expect(back.get().settings.prefs.workDir).toBe("/Users/me/project");
    expect(back.get().cubes[0]!.ai).toBeUndefined();
  });
});

// ---- 실행기: 프로세스 없는 대역(codexDouble)과 가짜 시계

type Double = ReturnType<typeof codexDouble> & { late(method: string, params: unknown): void };

// 가짜 Codex 서버. 대화 · 턴 번호는 프로세스마다 T1 · U1부터. 받은 스킬 폴더(extraRoots)의 SKILL.md를 목록으로 준다.
// fail의 메서드는 오류로, hold의 메서드는 답하지 않는다. early의 턴은 turn/start에 답하기 전에 끝남을 보낸다.
// late는 구독을 끊은 듣는 함수에도 알림을 보낸다(늦게 온 알림)
function server(o: { models?: unknown[]; fail?: string[]; hold?: string[]; early?: number[] } = {}): Double {
  let roots: string[] = [];
  let threads = 0;
  let turns = 0;
  const heard: ((method: string, params: unknown) => void)[] = [];
  const c = codexDouble({
    onCall(method, params, d) {
      if (o.fail?.includes(method)) throw new Error(`failed: ${method}`);
      if (o.hold?.includes(method)) return new Promise(() => {});
      const p = params as { extraRoots?: string[]; cwds?: string[] };
      if (method === "skills/extraRoots/set") {
        roots = p.extraRoots ?? [];
        return {};
      }
      if (method === "skills/list")
        return { data: (p.cwds ?? []).map((cwd) => ({ cwd, errors: [], skills: listed(roots) })) };
      if (method === "model/list") return { data: o.models ?? [] };
      if (method === "thread/start") return { thread: { id: `T${++threads}` } };
      if (method === "turn/start") {
        const k = ++turns;
        const threadId = (params as { threadId: string }).threadId;
        if (o.early?.includes(k)) {
          d.note("item/completed", { threadId, turnId: `U${k}`, item: final(`e${k}`, `${k} 끝`) });
          d.note("turn/completed", { threadId, turn: { id: `U${k}`, status: "completed", error: null } });
        }
        return { turn: { id: `U${k}` } };
      }
      if (method === "turn/interrupt") return {};
      throw new Error(`unknown method: ${method}`);
    },
  });
  const onNote = c.onNote;
  return Object.assign(c, {
    onNote(fn: (method: string, params: unknown) => void) {
      heard.push(fn);
      return onNote(fn);
    },
    late(method: string, params: unknown) {
      for (const fn of heard) fn(method, params);
    },
  });
}

function listed(roots: string[]) {
  return roots.flatMap((root) =>
    (existsSync(root) ? readdirSync(root) : []).flatMap((dir) => {
      const file = join(root, dir, "SKILL.md");
      if (!existsSync(file)) return [];
      const name = /^name:\s*(.+)$/m.exec(readFileSync(file, "utf8"))?.[1]?.trim() ?? dir;
      return [{ name, description: "", path: realpathSync(file), enabled: true, scope: "user" }];
    }),
  );
}

// Codex 항목 견본
const say = (id: string, text: string) => ({ type: "agentMessage", id, text, phase: "commentary" });
const final = (id: string, text: string) => ({ type: "agentMessage", id, text, phase: "final_answer" });
const ls = (id: string, path = "src") => ({
  type: "commandExecution",
  id,
  command: `ls ${path}`,
  commandActions: [{ type: "listFiles", command: `ls ${path}`, path }],
  status: "inProgress",
});
const readOf = (id: string, path: string) => ({
  type: "commandExecution",
  id,
  command: `cat ${path}`,
  commandActions: [{ type: "read", command: `cat ${path}`, name: "SKILL.md", path }],
  status: "inProgress",
});
// 끝난 읽기 명령(종료 코드 0이면 completed, 아니면 failed)
const doneOf = (id: string, path: string, exitCode = 0) => ({
  ...readOf(id, path),
  status: exitCode === 0 ? "completed" : "failed",
  exitCode,
});

describe("실행기(대역 · 가짜 시계)", () => {
  let r: Awaited<ReturnType<typeof rig>>;
  let base: string; // 데이터 폴더의 부모(데이터 폴더 밖 표식을 두는 곳)
  let data: string;
  let work: string;
  let exec: AiExec;
  let opened: Double[];
  let make: () => Promise<Codex>;
  let phases: (string | undefined)[];
  let frames: LibFrame[]; // 실행기가 작업을 시작할 때 읽는 지금 틀
  let ver: (id: string) => number | null; // 설치된 스킬 사본의 판
  let saveStage: (id: string, at: number, result: string) => void; // 단계 결과를 기록에 남기는 곳

  beforeEach(async () => {
    vi.useFakeTimers();
    frames = DEFAULT_FRAMES;
    ver = () => 2;
    base = freshDir("base");
    data = join(base, "data");
    mkdirSync(data);
    work = freshDir("work");
    opened = [];
    make = () => Promise.resolve(remember(server()));
    const archive = openAiArchive(data);
    saveStage = archive.stageResult;
    r = await rig(
      {},
      {
        archive,
        exec: (store: Store) =>
          (exec = createAiExec({
            store,
            dataDir: data,
            stageResult: (id, at, result) => saveStage(id, at, result),
            open: () => make(),
            frames: () => frames,
            skillVersion: (id) => ver(id),
          })),
      },
    );
    r.store.change((s) => {
      s.settings.prefs.workDir = work;
      const a = s.cubes[0]!;
      a.mode = "ai";
      a.settings = [{ usage: "u1", stage: "plan" }];
      a.current = 0;
    });
    phases = [undefined];
    r.store.subscribe((s) => {
      const p = s.cubes.find((c) => c.mac4 === A)?.ai?.phase;
      if (phases.at(-1) !== p) phases.push(p);
    });
  });
  afterEach(() => {
    exec.stopAll();
    vi.useRealTimers();
  });

  const remember = (c: Double) => (opened.push(c), c);
  const a = () => r.cube(A);
  const ai = () => a().ai!;
  const flow = () => ai().flow;
  const cx = () => opened.at(-1)!;
  const calls = (m: string, c: Double = cx()) => c.calls.filter((x) => x.method === m).map((x) => x.params);
  const threads = (c?: Double) => calls("thread/start", c) as Record<string, unknown>[];
  const turnsOf = (c?: Double) => calls("turn/start", c) as { threadId: string; input: unknown[]; effort?: string }[];
  const flush = () => vi.advanceTimersByTimeAsync(0);
  const item = (k: number, phase: "started" | "completed", it: object, c: Double = cx()) =>
    c.note(`item/${phase}`, { threadId: `T${k}`, turnId: `U${k}`, item: it });
  const ended = (k: number, status = "completed", error: string | null = null, c: Double = cx()) =>
    c.note("turn/completed", {
      threadId: `T${k}`,
      turn: { id: `U${k}`, status, error: error ? { message: error } : null },
    });
  const setting = (usage: string, stage: string) =>
    r.store.change((s) => {
      s.cubes[0]!.settings = [{ usage, stage }];
      s.cubes[0]!.current = 0;
    });
  // 기본 틀의 지시문과 그 프리셋 과정의 할 일로 만든 단계 파일 본문
  const md = (usage: string, key: string) => {
    const u = r.store.get().usages.find((x) => x.id === usage)!;
    return runMd(
      DEFAULT_FRAMES.find((f) => f.id === u.frame)!,
      u.stages.find((x) => x.key === key)!,
    )!;
  };
  // 개발 틀의 그 과정 역할만 바꾼 틀
  const withRole = (key: string, role: string): LibFrame[] =>
    DEFAULT_FRAMES.map((f) =>
      f.id === "dev" ? { ...f, stages: f.stages.map((x) => (x.key === key ? { ...x, role } : x)) } : f,
    );
  // n번째 프로세스(작업마다 하나)에 준 스킬 임시 폴더
  const tmpOf = (n: number) =>
    (calls("skills/extraRoots/set", opened[n - 1]!)[0] as { extraRoots: string[] }).extraRoots[0]!;
  const busyRows = () => flow().filter((f) => "busy" in f && f.busy);
  const start = async (task = "로그인 고치기") => {
    await r.api.startAi(0, task);
    await flush();
  };
  // 과정 하나를 끝낸다: 마지막 답을 보내고 턴을 끝낸다
  const finishTurn = async (k: number, answer: string, c: Double = cx()) => {
    item(k, "completed", final(`e${k}`, answer), c);
    ended(k, "completed", null, c);
    await flush();
  };

  it("같은 슬롯에 첨부를 다시 준비하면 앞 사본을 지운다", () => {
    const file = [{ name: "a.txt", base64: "YQ==" }];
    exec.prepareAttachments!(0, file, work);
    exec.prepareAttachments!(0, file, work);
    exec.stopAll();
    const root = attachmentRoots(data).app;
    expect(existsSync(root) ? readdirSync(root).filter((n) => n.startsWith("attachments-")) : []).toEqual([]);
  });

  it("단계 결과를 기록하지 못해도 작업은 다음 단계로 넘어간다", async () => {
    setting("u1", "all");
    await start();
    saveStage = () => {
      throw new Error("작업 기록을 찾을 수 없어요");
    };
    await finishTurn(1, "기획 결과");
    expect(ai().at).toBe(1);
    expect(ai().phase).toBe("run");
  });

  it("화면에 접힌 앞 단계도 실행 기록에서는 마지막 답 전체를 읽는다", async () => {
    setting("u1", "all");
    await start();
    const id = ai().id!;
    const answer = "결과".repeat(18_000);
    await finishTurn(1, answer);
    expect((await r.api.getAiConversation(id)).runs[0]!.stages[0]?.result).toBe(answer);
    await finishTurn(2, "설계 결과");
    await r.api.stopAi(0);
    const restored = openAiArchive(data).get(id);
    expect(restored.phase).toBe("halt");
    expect(restored.stages[1]?.result).toBe("설계 결과");
  });

  it("상수: 한도 20분, 흐름 200줄, 넘기는 답 32,000자", () => {
    expect([STAGE_LIMIT_MS, FLOW_MAX, HANDOFF_MAX]).toEqual([1_200_000, 200, 32_000]);
  });

  it("원본 경로 없이 같은 이름의 첨부들을 읽기 전용 사본으로 보내고 끝나면 지운다", async () => {
    await r.api.startAi(0, "파일을 읽어 줘", undefined, [
      { name: "자료.txt", base64: "b25l" },
      { name: "자료.txt", base64: "dHdv" },
    ]);
    await flush();
    expect(ai().attachmentNames).toEqual(["자료.txt", "자료.txt"]);
    expect(JSON.stringify(r.store.get())).not.toContain("b25l");
    const input = turnsOf()[0]!.input as { type: string; text: string }[];
    const manifest = JSON.parse(input[1]!.text.split("\n").slice(1).join("\n")) as { name: string; path: string }[];
    expect(manifest.map((f) => f.name)).toEqual(["자료.txt", "자료.txt"]);
    expect(manifest.map((f) => readFileSync(f.path, "utf8"))).toEqual(["one", "two"]);
    expect(manifest.every((f) => !f.path.startsWith(work) && !f.path.startsWith(tmpOf(1)))).toBe(true);
    if (process.platform !== "win32") {
      expect(statSync(manifest[0]!.path).mode & 0o377).toBe(0);
      expect(statSync(dirname(manifest[0]!.path)).mode & 0o077).toBe(0);
    }
    await r.api.stopAi(0);
    expect(manifest.some((f) => existsSync(f.path))).toBe(false);
  });

  it.skipIf(process.platform === "win32")("승인을 기다리는 동안 링크로 바뀐 첨부는 GPT에 보내지 않는다", async () => {
    setting("u1", "implement");
    await r.api.startAi(0, "일", undefined, [{ name: "자료.txt", base64: "YQ==" }]);
    const root = join(data, "ai");
    const dir = join(root, readdirSync(root)[0]!);
    const path = join(
      dir,
      readdirSync(dir).find((f) => f.endsWith(".txt"))!,
    );
    const outside = join(base, "untouched.txt");
    writeFileSync(outside, "원본");
    rmSync(path);
    symlinkSync(outside, path);
    await r.api.answerAi(0, true);
    await flush();
    expect(ai().phase).toBe("fail");
    expect(turnsOf()).toHaveLength(0);
    expect(readFileSync(outside, "utf8")).toBe("원본");
    expect(existsSync(dir)).toBe(false);
  });

  it("다시 켤 때 종료된 프로세스의 사본만 정리하고 활성 작업과 다른 파일은 보존한다", async () => {
    await r.api.startAi(0, "일", undefined, [{ name: "x.txt", base64: "YQ==" }]);
    await flush();
    const input = turnsOf()[0]!.input as { text: string }[];
    const active = dirname(JSON.parse(input[1]!.text.split("\n")[1]!)[0].path as string);
    const root = dirname(active);
    const dead = spawnSync(process.execPath, ["-e", ""]).pid;
    const stale = join(root, `attachments-${dead}-ABC123`);
    const mixed = join(root, `attachments-${dead}-DEF456`);
    const unknown = join(root, `attachments-${dead}-UVW123`);
    cpSync(active, stale, { recursive: true });
    cpSync(active, mixed, { recursive: true });
    chmodSync(stale, 0o700);
    chmodSync(mixed, 0o700);
    writeFileSync(join(mixed, "사용자 파일.txt"), "보존");
    mkdirSync(unknown);
    writeFileSync(join(unknown, "1.txt"), "보존");
    createAiExec({ store: r.store, dataDir: data, open: make, frames: () => frames, skillVersion: ver });
    expect(existsSync(stale)).toBe(false);
    expect(existsSync(active)).toBe(true);
    expect(readFileSync(join(mixed, "사용자 파일.txt"), "utf8")).toBe("보존");
    expect(readFileSync(join(unknown, "1.txt"), "utf8")).toBe("보존");
  });

  it("작업 폴더가 앱 데이터를 포함하면 temp로 분리하고 쓰기 턴의 임시 폴더 권한을 닫는다", async () => {
    setting("u1", "implement");
    r.store.change((s) => {
      s.settings.prefs.workDir = base;
    });
    const args = JSON.parse(JSON.stringify([0, "비교", undefined, [{ name: "x.txt", base64: "YQ==" }]])) as Parameters<
      typeof r.api.startAi
    >;
    await r.api.startAi(...args);
    await r.api.answerAi(0, true);
    await flush();
    const turn = turnsOf()[0]!;
    expect(turn).toMatchObject({
      sandboxPolicy: { type: "workspaceWrite", writableRoots: [], excludeTmpdirEnvVar: true, excludeSlashTmp: true },
    });
    const input = turn.input as { text: string }[];
    const path = JSON.parse(input[1]!.text.split("\n")[1]!)[0].path as string;
    expect(path.startsWith(realpathSync(base) + sep)).toBe(false);
    expect(readFileSync(path, "utf8")).toBe("a");
    await r.api.stopAi(0);
    expect(existsSync(path)).toBe(false);
  });

  it.skipIf(process.platform === "win32")(
    "첨부를 선택한 뒤 작업 폴더 링크가 바뀌어도 처음 폴더에서 실행한다",
    async () => {
      const alias = join(base, "work-link");
      symlinkSync(work, alias);
      setting("u1", "implement");
      r.store.change((s) => {
        s.settings.prefs.workDir = alias;
      });
      await r.api.startAi(0, "일", undefined, [{ name: "x.txt", base64: "YQ==" }]);
      rmSync(alias);
      symlinkSync(data, alias);
      await r.api.answerAi(0, true);
      await flush();
      expect(threads()[0]?.cwd).toBe(realpathSync(work));
    },
  );

  it("파일 경로와 잘못된 본문은 작업을 시작하기 전에 거절한다", async () => {
    for (const f of [
      { name: "../x", base64: "YQ==" },
      { name: "x", base64: "@@@" },
    ]) {
      await expect(r.api.startAi(0, "일", undefined, [f])).rejects.toThrow("첨부");
      expect(a().ai).toBeUndefined();
    }
  });

  it.skipIf(process.platform === "win32")("첨부를 준비할 때 ai 폴더가 링크면 거절하고 대상은 그대로 둔다", async () => {
    symlinkSync(work, join(data, "ai"));
    await expect(r.api.startAi(0, "일", undefined, [{ name: "x", base64: "YQ==" }])).rejects.toThrow();
    expect(a().ai).toBeUndefined();
    expect(readdirSync(work)).toEqual([]);
  });

  it("이번 실행의 옵션을 Codex 대화와 턴에 전달한다", async () => {
    await r.api.startAi(0, "일", { model: "chosen", effort: "high" });
    await flush();
    expect(threads()[0]).toMatchObject({ model: "chosen" });
    expect(turnsOf()[0]).toMatchObject({ effort: "high" });
  });

  it("프리셋 폴더·모델·생각 세기·제한 시간을 실제 단계 호출에 전달한다", async () => {
    r.store.change((s) => {
      s.settings.prefs.workDir = "";
      s.usages.find((u) => u.id === "u1")!.runSettings = {
        workDir: work,
        model: "chosen",
        webSearch: true,
        effort: "high",
        stageMinutes: 1,
      };
    });
    await start();
    expect(threads()[0]).toMatchObject({
      cwd: work,
      model: "chosen",
      sandbox: "read-only",
      config: { web_search: "cached" },
    });
    expect(turnsOf()[0]).toMatchObject({ effort: "high" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ai()).toMatchObject({ phase: "fail", error: "시간이 넘어 멈췄어요" });
  });

  it("읽기 과정 하나: 읽기 전용으로 열고 흐름이 차례로 바뀌며 done, 프로세스와 임시 폴더가 남지 않는다", async () => {
    await start();
    expect(threads()).toEqual([
      {
        cwd: work,
        sandbox: "read-only",
        approvalPolicy: "never",
        config: { web_search: "disabled" },
        developerInstructions: `일하는 태도: 타입 안전성, 작은 단위로, 기존 규칙 존중\n\n${md("u1", "plan")}\n\n이번 단계에서는 스킬을 사용하지 않는다.`,
        ephemeral: true,
      },
    ]);
    expect(turnsOf()).toEqual([{ threadId: "T1", input: [{ type: "text", text: "로그인 고치기" }] }]);
    expect(existsSync(tmpOf(1))).toBe(true);
    expect(dirname(tmpOf(1))).toBe(join(data, "ai"));
    expect(basename(tmpOf(1))).toMatch(/^run-.+/);
    item(1, "completed", say("m1", "볼게요"));
    expect(flow()).toEqual([{ id: "m1", kind: "say", text: "볼게요" }]);
    item(1, "started", ls("c1"));
    expect(flow()[1]).toEqual({ id: "c1", kind: "act", verb: "list", text: "src", busy: true });
    item(1, "completed", ls("c1"));
    expect(flow()).toHaveLength(2);
    expect(flow()[1]).toMatchObject({ id: "c1", busy: false });
    await finishTurn(1, "끝났어요");
    expect(ai()).toMatchObject({ phase: "done", at: 0 });
    expect(flow().map((f) => f.kind)).toEqual(["say", "act", "end"]);
    expect(cx().closed).toBe(true);
    expect(existsSync(tmpOf(1))).toBe(false);
    expect(phases).toEqual([undefined, "run", "done"]);
  });

  it("첫 단계 입력 맨 앞에 앞 내용을 붙이고 다음 단계에는 붙이지 않는다", async () => {
    setting("u1", "all");
    let put = false;
    r.store.subscribe((s) => {
      const x = s.cubes.find((c) => c.mac4 === A)?.ai;
      if (x?.phase === "run" && !x.context && !put) {
        put = true;
        r.store.change((t) => (t.cubes[0]!.ai!.context = "앞서 이 대화에서 한 일:\n로그인을 고쳤다"));
      }
    });
    await start("다음 일");
    const first = turnsOf()[0]!.input[0] as { text: string };
    expect(first.text).toBe("앞서 이 대화에서 한 일:\n로그인을 고쳤다\n\n다음 일");
    await finishTurn(1, "기획 끝");
    const second = turnsOf()[1]!
      .input.map((x) => (x as { text?: string }).text)
      .join("\n");
    expect(second).toContain("다음 일");
    expect(second).not.toContain("로그인을 고쳤다");
  });

  it("앞 내용이 없으면 입력은 그대로다", async () => {
    await start();
    expect(turnsOf()[0]!.input).toEqual([{ type: "text", text: "로그인 고치기" }]);
  });

  it("파일 변경은 모든 경로와 종류를 남긴다", async () => {
    await start();
    item(1, "completed", {
      type: "fileChange",
      id: "f1",
      status: "completed",
      changes: [
        { path: "a.ts", kind: { type: "update" }, diff: "" },
        { path: join(work, "src/b.ts"), kind: { type: "add" }, diff: "" },
        { path: "c.ts", diff: "" },
      ],
    });
    expect(flow()[0]).toEqual({
      id: "f1",
      kind: "act",
      verb: "edit",
      text: "a.ts 외 2개",
      busy: false,
      changes: [
        { path: "a.ts", kind: "update" },
        { path: "src/b.ts", kind: "add" },
        { path: "c.ts", kind: null },
      ],
    });
  });

  it("실패하거나 거절된 패치의 파일은 고친 파일에 넣지 않는다", async () => {
    await start();
    for (const [id, status] of [
      ["f1", "failed"],
      ["f2", "declined"],
    ])
      item(1, "completed", {
        type: "fileChange",
        id,
        status,
        changes: [{ path: "a.ts", kind: { type: "delete" }, diff: "" }],
      });
    expect(ai().files).toBeUndefined();
  });

  it("작업 폴더 안의 ..로 시작하는 이름도 상대 경로로 남긴다", async () => {
    await start();
    item(1, "completed", {
      type: "fileChange",
      id: "f1",
      status: "completed",
      changes: [{ path: join(work, "..notes/a.md"), kind: { type: "add" }, diff: "" }],
    });
    expect(ai().files).toEqual([{ path: join("..notes", "a.md"), kind: "add" }]);
  });

  it("고친 파일은 단계를 넘어도 · 중간에 멈춰도 남는다", async () => {
    setting("u1", "all");
    await start();
    const edit = (id: string, ...c: [string, string][]) => ({
      type: "fileChange",
      id,
      status: "completed",
      changes: c.map(([path, type]) => ({ path, kind: { type }, diff: "" })),
    });
    item(1, "completed", edit("f1", ["a.ts", "update"], ["b.ts", "update"]));
    await finishTurn(1, "기획 끝");
    item(2, "completed", edit("f2", ["b.ts", "add"]));
    expect(ai().files).toEqual([
      { path: "a.ts", kind: "update" },
      { path: "b.ts", kind: "add" },
    ]);
    exec.stop(0);
    expect(ai().files).toHaveLength(2);
  });

  it("1단계에서 고친 뒤 멈춰도 고친 파일이 남는다", async () => {
    setting("u1", "all");
    await start();
    item(1, "completed", {
      type: "fileChange",
      id: "f1",
      status: "completed",
      changes: [{ path: "a.ts", kind: { type: "update" }, diff: "" }],
    });
    await r.api.stopAi(0);
    expect(ai().files).toEqual([{ path: "a.ts", kind: "update" }]);
  });

  it("마지막 답이 없으면 마지막 중간 말을 마지막 답으로 바꾼다", async () => {
    await start();
    item(1, "completed", say("m1", "첫 말"));
    item(1, "completed", say("m2", "둘째 말"));
    ended(1);
    await flush();
    expect(flow()).toEqual([
      { id: "m1", kind: "say", text: "첫 말" },
      { id: "m2", kind: "end", text: "둘째 말" },
    ]);
  });

  it("흐름이 200줄을 넘으면 접힌 앞 과정이 아닌 가장 오래된 줄부터 버린다", async () => {
    setting("u1", "all");
    await start();
    await finishTurn(1, "기획 끝");
    for (let i = 0; i < FLOW_MAX + 5; i++) item(2, "completed", ls(`c${i}`));
    expect(flow()).toHaveLength(FLOW_MAX);
    expect(flow()[0]).toEqual({ id: "prev-0", kind: "prev", text: "기획", result: "기획 끝" });
    expect(flow()[1]!.id).toBe("c6");
    expect(flow().at(-1)!.id).toBe(`c${FLOW_MAX + 4}`);
  });

  it("단계마다 확인은 결과를 보여준 뒤 기다리고 큐브 승인과 쓰기 승인을 구분한다", async () => {
    setting("u1", "all");
    await r.api.startAi(0, "일", { progression: "review" });
    await flush();
    await finishTurn(1, "첫 결과");
    expect(ai()).toMatchObject({ at: 1, phase: "ask", ask: { kind: "stage" } });
    expect(flow()[0]).toMatchObject({ result: "첫 결과" });
    expect(threads()).toHaveLength(1);
    r.pad.send("tap1", { id: A });
    await flush();
    expect(ai().asked).toBeUndefined();
    await finishTurn(2, "둘째 결과");
    const checkpoint = { runId: ai().id!, at: 2, kind: "stage" as const };
    await r.api.answerAi(0, true, checkpoint);
    await flush();
    expect(ai()).toMatchObject({ phase: "ask", ask: { q: "파일을 고쳐도 될까요?" } });
    await expect(r.api.answerAi(0, true, checkpoint)).rejects.toThrow("질문이 바뀌었어요");
    expect(ai().asked).toBeUndefined();
    expect(threads()).toHaveLength(2);
    await r.api.answerAi(0, false);
    await flush();
    expect(ai().phase).toBe("halt");
    expect(threads()).toHaveLength(2);
  });

  it.each(["api", "tap"])(
    "전체 과정 넷: 셋째(쓰기)만 묻고 답(%s) 뒤에 workspace-write로 연다. 앞 과정의 답을 넘긴다",
    async (how) => {
      setting("u1", "all");
      await start("일");
      const long1 = "가".repeat(5000);
      item(1, "completed", final("e1", long1));
      expect(flow().at(-1)).toEqual({ id: "e1", kind: "end", text: "가".repeat(4000) });
      ended(1);
      await flush();
      expect(ai()).toMatchObject({ phase: "run", at: 1 });
      expect(flow()).toEqual([{ id: "prev-0", kind: "prev", text: "기획", result: long1.slice(0, 4000) }]);
      expect(turnsOf()[1]!.input).toEqual([
        { type: "text", text: `앞 과정(기획)의 결과:\n${long1}\n\n이번에 할 일:\n일` },
      ]);
      const long2 = "나".repeat(31_990) + "다".repeat(10_010);
      await finishTurn(2, long2);
      // 셋째(구현)는 쓰기: 열기 전에 묻는다
      expect(ai()).toMatchObject({ phase: "ask", at: 2, ask: { q: "파일을 고쳐도 될까요?", d: "구현: 일" } });
      expect(threads()).toHaveLength(2);
      if (how === "api") await r.api.answerAi(0, true);
      else r.pad.send("tap1", { id: A });
      await flush();
      expect(ai()).toMatchObject({ phase: "run", asked: true });
      expect(threads()).toHaveLength(3);
      expect(turnsOf()[2]!.input).toEqual([
        { type: "text", text: `앞 과정(설계)의 결과:\n${"나".repeat(31_990)}${"다".repeat(10)}\n\n이번에 할 일:\n일` },
      ]);
      await finishTurn(3, "구현 끝");
      item(4, "completed", say("m4", "검토할게요"));
      await finishTurn(4, "검토 끝");
      expect(threads().map((x) => x.sandbox)).toEqual(["read-only", "read-only", "workspace-write", "read-only"]);
      // 과정마다 Codex가 대화 기록을 디스크에 남기지 않게 한다
      expect(threads().map((x) => x.ephemeral)).toEqual([true, true, true, true]);
      expect(threads().map((x) => x.developerInstructions)).toEqual(
        ["plan", "design", "implement", "review"].map(
          (k) =>
            `일하는 태도: 타입 안전성, 작은 단위로, 기존 규칙 존중\n\n${md("u1", k)}\n\n이번 단계에서는 스킬을 사용하지 않는다.`,
        ),
      );
      expect(ai()).toMatchObject({ phase: "done", at: 3 });
      expect(flow()).toEqual([
        { id: "prev-0", kind: "prev", text: "기획", result: long1.slice(0, 4000) },
        { id: "prev-1", kind: "prev", text: "설계", result: long2.slice(0, 4000) },
        { id: "prev-2", kind: "prev", text: "구현", result: "구현 끝" },
        { id: "m4", kind: "say", text: "검토할게요" },
        { id: "e4", kind: "end", text: "검토 끝" },
      ]);
      expect(phases.filter((p) => p === "ask")).toHaveLength(1);
      expect(opened).toHaveLength(1);
      expect(cx().closed).toBe(true);
    },
  );

  it("한 작업에서 두 번 묻지 않는다: 쓰기 과정이 둘이어도 한 번 예 뒤에 둘째도 workspace-write로 연다", async () => {
    setting("u1", "all");
    const d = draftFromSample(DEFAULT_FRAMES, "쓰기와 검토", "big");
    d.stages = [
      { key: "implement", title: "구현", access: "write", tasks: ["구현하기"], skills: [] },
      { key: "review", title: "검토", access: "write", tasks: ["문제 고치기"], skills: [] },
    ];
    setting(await presetTestApi(r.store).reviewAndSave(d), "all");
    await start("일");
    expect(ai()).toMatchObject({ phase: "ask", ask: { q: "파일을 고쳐도 될까요?", d: "구현: 일" } });
    await r.api.answerAi(0, true);
    await flush();
    await finishTurn(1, "구현 끝");
    expect(ai()).toMatchObject({ phase: "run", at: 1, asked: true });
    expect(threads().map((x) => x.sandbox)).toEqual(["workspace-write", "workspace-write"]);
    await finishTurn(2, "검토 끝");
    expect(ai().phase).toBe("done");
    expect(phases).toEqual([undefined, "ask", "run", "done"]);
  });

  it.each([
    ["구현만 · API", "api"],
    ["구현만 · 두 번 두드림", "tap"],
    ["작은 작업 · API", "api"],
    ["작은 작업 · 두 번 두드림", "tap"],
  ])("쓰기 과정 하나(%s): 시작하자마자 묻고 아니오면 halt, 프로세스를 열지 않았다", async (name, how) => {
    if (name.startsWith("구현만")) setting("u1", "implement");
    else
      setting(
        await presetTestApi(r.store).reviewAndSave(draftFromSample(DEFAULT_FRAMES, "README의 오타 고치기", "small")),
        "all",
      );
    await r.api.startAi(0, "오타 고치기");
    expect(ai()).toMatchObject({
      phase: "ask",
      ask: { q: "파일을 고쳐도 될까요?", d: `${name.startsWith("구현만") ? "구현" : "바로 하기"}: 오타 고치기` },
    });
    if (how === "api") await r.api.answerAi(0, false);
    else r.pad.send("tap", { id: A });
    await flush();
    expect(ai().phase).toBe("halt");
    expect(a().mode).toBe("ai");
    expect(opened).toEqual([]);
  });

  it("작업을 시작할 때 지금 틀의 지시문으로 md를 만든다", async () => {
    const api = presetTestApi(r.store);
    const id = await api.reviewAndSave(await api.draftUsage("블로그 만들기", "big"));
    setting(id, "implement");
    frames = withRole("implement", "새 역할");
    await r.api.startAi(0, "일");
    await r.api.answerAi(0, true);
    await flush();
    expect(threads()[0]!.developerInstructions).toContain("## 역할\n새 역할");
    expect(threads()[0]!.developerInstructions).toContain("1. 작은 단위로 나눠 하나씩 구현한다");
  });

  it("도는 중에 틀이 바뀌어도 이번 작업의 다음 과정은 시작 때 지시문으로 간다", async () => {
    setting("u1", "all");
    await start();
    frames = withRole("design", "새 역할");
    await finishTurn(1, "기획 끝");
    expect(threads()[1]!.developerInstructions).toContain(md("u1", "design"));
    expect(threads()[1]!.developerInstructions).not.toContain("새 역할");
  });

  it("모든 단계는 작업 시작 때의 기본 지침을 사용자 입력으로 받는다", async () => {
    const body = "# 원칙\n- 근거를 표시한다.";
    setting("u1", "all");
    r.store.change((s) => {
      s.defaultGuide = { id: "guide", name: "원칙", body };
    });
    await start("원본 조사");
    r.store.change((s) => {
      delete s.defaultGuide;
    });
    await finishTurn(1, "조사 결과");
    expect(turnsOf()).toHaveLength(2);
    for (const turn of turnsOf()) {
      expect(turn.input).toContainEqual({ type: "text", text: expect.stringContaining(body) });
      expect(turn.input).toContainEqual({ type: "text", text: expect.stringContaining("원본 조사") });
    }
    expect(JSON.stringify(turnsOf()[1]!.input)).toContain("조사 결과");
    for (const thread of threads()) {
      expect(thread.developerInstructions).not.toContain(body);
      expect(thread).toMatchObject({ approvalPolicy: "never", sandbox: "read-only" });
    }
  });

  it("지금 틀에 그 틀이 없으면 Codex를 열지 않고 실패한다", async () => {
    frames = DEFAULT_FRAMES.filter((f) => f.id !== "dev");
    await start();
    expect(ai()).toMatchObject({ phase: "fail", error: "틀을 찾을 수 없어요" });
    expect(opened).toEqual([]);
  });

  it("묻는 글은 할 일의 앞 80자다", async () => {
    setting("u1", "implement");
    await r.api.startAi(0, "x".repeat(100));
    expect(ai().ask!.d).toBe(`구현: ${"x".repeat(80)}`);
  });

  it("권한: 저장된 프리셋의 읽기 과정이 쓰기로 고쳐져 있어도 읽기 전용으로 열고 묻지 않는다", async () => {
    r.store.change((s) => void (s.usages.find((u) => u.id === "u1")!.stages[0]!.access = "write"));
    await start();
    expect(ai().stages[0]!.access).toBe("read");
    expect(threads()[0]).toMatchObject({ sandbox: "read-only" });
    expect(phases).not.toContain("ask");
  });

  describe("스킬", () => {
    const skill = (id: string, installed: boolean): Skill => ({
      id,
      name: id,
      desc: "",
      source: "pc",
      url: null,
      installed,
      access: "read",
      license: null,
      version: 0,
    });
    const put = (dir: string, name: string) => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: 견본\n---\n본문 ${name}\n`);
    };
    // 과정에 받은 스킬 k-good(SKILL.md의 이름은 good-skill)과 받지 않은 k-not을 단다
    const prepare = (ids: string[], installed: Skill[]) =>
      r.store.change((s) => {
        s.usages.find((u) => u.id === "u1")!.stages[0]!.skills = ids;
        s.skills = installed;
      });
    beforeEach(() => {
      const good = join(data, "skills", "k-good");
      put(good, "good-skill");
      mkdirSync(join(good, "refs"));
      writeFileSync(join(good, "refs", "a.md"), "참고");
      writeFileSync(join(base, "outside.txt"), "밖");
      symlinkSync(join(base, "outside.txt"), join(good, "link.txt"));
      prepare(["k-good", "k-not"], [skill("k-good", true), skill("k-not", false)]);
    });
    const skillFile = () => realpathSync(join(tmpOf(1), "k-good", "SKILL.md"));

    it("철회된 스킬은 과정 임시 폴더에 복사하지 않는다", async () => {
      prepare(["k-good"], [{ ...skill("k-good", true), state: "revoked" }]);
      await start("그냥 고쳐 줘");
      expect(readdirSync(tmpOf(1))).toEqual([]);
    });
    it("사용 안 함인 스킬은 연결되어 있고 이름으로 불러도 실행에 넘기지 않는다", async () => {
      await r.api.setSkillBlocked("k-good", true);
      await start("$good-skill로 고쳐 줘");
      expect(readdirSync(tmpOf(1))).toEqual([]);
      expect(turnsOf()[0]!.input).toHaveLength(1);
      expect(threads()[0]!.developerInstructions).not.toContain("k-good");
    });

    it.each([
      ["$good-skill 써서 고쳐 줘", "user"],
      ["$k-good 써서 고쳐 줘", "user"],
      ["그냥 고쳐 줘", "self"],
      ["$k-not 과 $theme-factory 로 고쳐 줘", "self"],
    ])("%s → 받은 스킬 하나만 임시 폴더에 두고, 읽기는 %s", async (task, by) => {
      await start(task);
      expect(calls("skills/extraRoots/set")).toEqual([{ extraRoots: [tmpOf(1)] }]);
      expect(calls("skills/list")).toEqual([{ cwds: [work], forceReload: true }]);
      expect(readdirSync(tmpOf(1))).toEqual(["k-good"]);
      expect(readdirSync(join(tmpOf(1), "k-good")).sort()).toEqual(["SKILL.md", "refs"]); // 링크는 복사하지 않는다
      expect(readFileSync(join(tmpOf(1), "k-good", "refs", "a.md"), "utf8")).toBe("참고");
      const instructions = threads()[0]!.developerInstructions;
      expect(instructions).toContain("할 일에 적힌 사용 조건");
      expect(instructions).toContain("good-skill (k-good)");
      expect(instructions).not.toContain("k-not");
      const input = turnsOf()[0]!.input;
      expect(input[0]).toEqual({ type: "text", text: task });
      expect(input.slice(1)).toEqual(by === "user" ? [{ type: "skill", name: "good-skill", path: skillFile() }] : []);
      item(1, "started", readOf("c1", skillFile()));
      expect(flow()).toEqual([{ id: "c1", kind: "skill", skill: "k-good", by, busy: true }]);
      item(1, "completed", readOf("c1", skillFile()));
      expect(flow()).toEqual([{ id: "c1", kind: "skill", skill: "k-good", by, busy: false }]);
      // 받아 둔 원본 폴더의 SKILL.md는 스킬 줄이 아니다
      item(1, "completed", readOf("c2", realpathSync(join(data, "skills", "k-good", "SKILL.md"))));
      expect(flow()[1]).toMatchObject({ kind: "act", verb: "read" });
    });

    it("안전하지 않은 id · 링크인 스킬 폴더는 복사하지 않고 데이터 폴더 밖 파일은 그대로다", async () => {
      put(join(base, "x"), "outside"); // <데이터 폴더>/../x
      put(join(data, "x"), "inside"); // <데이터 폴더>/skills/../x
      symlinkSync(join(base, "x"), join(data, "skills", "k-link"));
      const ids = ["../x", "../../x", "../../../x", "..", ".", "k-link"];
      prepare(
        ids,
        ids.map((id) => skill(id, true)),
      );
      const before = readFileSync(join(base, "x", "SKILL.md"), "utf8");
      await start("$outside $inside $k-link 해 줘");
      expect(readdirSync(tmpOf(1))).toEqual([]);
      expect(turnsOf()[0]!.input).toHaveLength(1);
      expect(readFileSync(join(base, "x", "SKILL.md"), "utf8")).toBe(before);
      expect(readdirSync(base).sort()).toEqual(["data", "outside.txt", "x"]);
      expect(readdirSync(join(data, "ai"))).toEqual([basename(tmpOf(1))]);
    });
  });

  describe("읽은 스킬 모으기", () => {
    const sk = (id: string, source: Skill["source"]): Skill => ({
      id,
      name: id,
      desc: "",
      source,
      url: null,
      installed: true,
      access: "read",
      license: null,
      version: 0,
    });
    const setup = () => {
      for (const id of ["k-a", "k-b", "k-pc"]) {
        mkdirSync(join(data, "skills", id), { recursive: true });
        writeFileSync(join(data, "skills", id, "SKILL.md"), `---\nname: ${id}\ndescription: 견본\n---\n본문\n`);
      }
      r.store.change((s) => {
        s.usages.find((u) => u.id === "u1")!.stages[0]!.skills = ["k-a", "k-b", "k-pc"];
        s.skills = [sk("k-a", "list"), sk("k-b", "list"), sk("k-pc", "pc")];
      });
    };
    const file = (id: string) => realpathSync(join(tmpOf(1), id, "SKILL.md"));
    const read = () => ai().read;

    it("Codex가 읽은 목록 스킬만 판과 함께 read에 한 번씩 남는다", async () => {
      setup();
      await start();
      item(1, "started", readOf("c1", file("k-a")));
      item(1, "completed", doneOf("c1", file("k-a")));
      item(1, "completed", doneOf("c2", file("k-a")));
      item(1, "completed", doneOf("c3", file("k-pc")));
      expect(read()).toEqual([{ id: "k-a", version: 2 }]);
    });

    it("읽기 명령이 시작만 했거나 실패로 끝난 스킬은 read에 남기지 않는다", async () => {
      setup();
      await start();
      item(1, "started", readOf("c1", file("k-a")));
      item(1, "started", readOf("c2", file("k-b")));
      expect(read()).toEqual([]);
      item(1, "completed", doneOf("c1", file("k-a"), 1));
      item(1, "completed", doneOf("c2", file("k-b")));
      expect(read()).toEqual([{ id: "k-b", version: 2 }]);
    });

    it("한 명령이 스킬 둘을 읽으면 둘 다 읽은 차례대로 남는다", async () => {
      setup();
      await start();
      item(1, "completed", {
        ...doneOf("c1", file("k-b")),
        commandActions: [file("k-b"), file("k-a")].map((path) => ({
          type: "read",
          command: "cat",
          name: "SKILL.md",
          path,
        })),
      });
      expect(read()).toEqual([
        { id: "k-b", version: 2 },
        { id: "k-a", version: 2 },
      ]);
    });

    it("복사한 뒤 판이 올라도 복사할 때의 판이 남는다", async () => {
      setup();
      await start();
      ver = () => 3;
      item(1, "completed", doneOf("c1", file("k-a")));
      expect(read()).toEqual([{ id: "k-a", version: 2 }]);
    });

    it("복사할 때 판이 없는 스킬은 read에 남기지 않는다", async () => {
      setup();
      ver = (id) => (id === "k-a" ? null : 2);
      await start();
      item(1, "completed", doneOf("c1", file("k-a")));
      item(1, "completed", doneOf("c2", file("k-b")));
      expect(read()).toEqual([{ id: "k-b", version: 2 }]);
    });

    it("흐름이 FLOW_MAX를 넘어 잘려도 read는 남는다", async () => {
      setup();
      await start();
      item(1, "completed", doneOf("c-skill", file("k-a")));
      for (let i = 0; i < FLOW_MAX + 5; i++) item(1, "completed", ls(`c${i}`));
      expect(flow().some((f) => f.id === "c-skill")).toBe(false);
      expect(read()).toEqual([{ id: "k-a", version: 2 }]);
    });
  });

  describe("임시 폴더", () => {
    it("작업은 제가 만든 새 이름의 폴더만 쓰고 지운다: 이미 있는 ai/run-1은 그대로다", async () => {
      mkdirSync(join(data, "ai", "run-1"), { recursive: true });
      writeFileSync(join(data, "ai", "run-1", "marker.txt"), "남의 것");
      await start();
      expect(tmpOf(1)).not.toBe(join(data, "ai", "run-1"));
      await finishTurn(1, "끝");
      expect(ai().phase).toBe("done");
      expect(existsSync(tmpOf(1))).toBe(false);
      expect(readdirSync(join(data, "ai"))).toEqual(["run-1"]);
      expect(readFileSync(join(data, "ai", "run-1", "marker.txt"), "utf8")).toBe("남의 것");
    });

    it("ai가 다른 폴더로 가는 링크면 fail '작업 폴더를 준비하지 못했어요', 링크 너머는 그대로다", async () => {
      const other = freshDir("other");
      mkdirSync(join(other, "run-1"));
      writeFileSync(join(other, "run-1", "marker.txt"), "남의 것");
      writeFileSync(join(other, "keep.txt"), "둠");
      symlinkSync(other, join(data, "ai"));
      await start();
      expect(ai()).toMatchObject({ phase: "fail", error: "작업 폴더를 준비하지 못했어요" });
      expect(opened).toEqual([]);
      expect(readdirSync(other).sort()).toEqual(["keep.txt", "run-1"]);
      expect(readdirSync(join(other, "run-1"))).toEqual(["marker.txt"]);
    });

    it("다음 과정은 같은 폴더를 비우고 그 과정의 스킬만 둔다", async () => {
      mkdirSync(join(data, "skills", "k-good"), { recursive: true });
      writeFileSync(join(data, "skills", "k-good", "SKILL.md"), "---\nname: good-skill\n---\n본문\n");
      r.store.change((s) => {
        s.usages.find((u) => u.id === "u1")!.stages[0]!.skills = ["k-good"];
        s.usages.find((u) => u.id === "u1")!.stages[1]!.skills = [];
        s.skills = [
          {
            id: "k-good",
            name: "k-good",
            desc: "",
            source: "pc",
            url: null,
            installed: true,
            access: "read",
            license: null,
            version: 0,
          },
        ];
      });
      setting("u1", "all");
      await start();
      expect(readdirSync(tmpOf(1))).toEqual(["k-good"]);
      await finishTurn(1, "기획 끝");
      expect(calls("skills/extraRoots/set")).toEqual([{ extraRoots: [tmpOf(1)] }, { extraRoots: [tmpOf(1)] }]);
      expect(readdirSync(tmpOf(1))).toEqual([]);
    });
  });

  describe("생각 세기", () => {
    const models = (def: string) => [
      { id: "other", isDefault: false, defaultReasoningEffort: "low", supportedReasoningEfforts: [] },
      {
        id: "gpt",
        isDefault: true,
        defaultReasoningEffort: def,
        supportedReasoningEfforts: ["low", "medium", "high"].map((e) => ({ reasoningEffort: e, description: "" })),
      },
    ];
    it.each([
      [0, "medium", "low"],
      [1, "medium", undefined],
      [2, "medium", "high"],
      [2, "high", undefined],
      [0, "low", undefined],
      [0, "max", undefined],
    ] as const)("세기 %s · 기본값 %s → effort %s", async (effort, def, want) => {
      make = () => Promise.resolve(remember(server({ models: models(def) })));
      r.store.change((s) => void (s.cubes[0]!.effort = effort));
      await start();
      const t = turnsOf()[0]!;
      if (want) expect(t.effort).toBe(want);
      else expect(t).not.toHaveProperty("effort");
    });

    it("단계 effort가 프리셋 · 큐브 세기보다 먼저다", async () => {
      make = () => Promise.resolve(remember(server({ models: models("medium") })));
      r.store.change((s) => {
        s.cubes[0]!.effort = 2;
        const u = s.usages.find((x) => x.id === "u1")!;
        u.runSettings = { effort: "low" };
        u.stages.find((x) => x.key === "plan")!.effort = "medium";
        u.stages[1]!.model = "gpt";
      });
      setting("u1", "all");
      await start();
      await finishTurn(1, "끝");
      // 첫 단계: 단계 값 medium, 둘째 단계: 단계 값 없음 → 프리셋 low
      expect(
        turnsOf()
          .slice(0, 2)
          .map((x) => x.effort),
      ).toEqual(["medium", "low"]);
      expect(threads()[1]).toMatchObject({ model: "gpt" });
    });

    it("이번 실행에 고른 모델 · 세기가 단계 값보다 먼저다", async () => {
      r.store.change((s) => {
        const st = s.usages.find((x) => x.id === "u1")!.stages.find((x) => x.key === "plan")!;
        st.model = "stage-model";
        st.effort = "low";
      });
      setting("u1", "plan");
      await r.api.startAi(0, "일", { model: "chosen", effort: "high" });
      await flush();
      expect(threads()[0]).toMatchObject({ model: "chosen" });
      expect(turnsOf()[0]).toMatchObject({ effort: "high" });
    });

    it("이번 실행에 고른 값이 없으면 단계 값을 쓴다", async () => {
      r.store.change((s) => {
        const st = s.usages.find((x) => x.id === "u1")!.stages.find((x) => x.key === "plan")!;
        st.model = "stage-model";
        st.effort = "low";
      });
      setting("u1", "plan");
      await start();
      expect(threads()[0]).toMatchObject({ model: "stage-model" });
      expect(turnsOf()[0]).toMatchObject({ effort: "low" });
    });

    it("단계 effort도 프리셋 effort도 없으면 단계 model로 큐브 세기를 계산한다", async () => {
      make = () => Promise.resolve(remember(server({ models: models("medium") })));
      r.store.change((s) => {
        s.cubes[0]!.effort = 2;
        s.usages.find((x) => x.id === "u1")!.stages.find((x) => x.key === "plan")!.model = "other";
      });
      setting("u1", "plan");
      await start();
      // other의 지원 목록이 비어 큐브 세기를 못 올린다(기본 gpt였다면 high)
      expect(turnsOf()[0]).not.toHaveProperty("effort");
      expect(threads()[0]).toMatchObject({ model: "other" });
    });

    it("model/list가 거절돼도 세기 없이 작업은 돈다", async () => {
      make = () => Promise.resolve(remember(server({ fail: ["model/list"] })));
      r.store.change((s) => void (s.cubes[0]!.effort = 2));
      await start();
      expect(turnsOf()[0]).not.toHaveProperty("effort");
      expect(ai().phase).toBe("run");
      await finishTurn(1, "끝");
      expect(ai().phase).toBe("done");
    });

    it("일하는 중에 바꾼 세기는 다음 과정부터 먹는다", async () => {
      make = () => Promise.resolve(remember(server({ models: models("medium") })));
      setting("u1", "all");
      await start();
      r.store.change((s) => void (s.cubes[0]!.effort = 2));
      await finishTurn(1, "끝");
      expect(turnsOf().map((x) => x.effort)).toEqual([undefined, "high"]);
    });
  });

  describe("멈추기", () => {
    it("걸린 턴에서 stopAi: turn/interrupt를 보내고 halt, 프로세스를 닫고 도는 줄이 없다", async () => {
      await start();
      item(1, "started", ls("c1"));
      await r.api.stopAi(0);
      expect(calls("turn/interrupt")).toEqual([{ threadId: "T1", turnId: "U1" }]);
      expect(ai().phase).toBe("halt");
      expect(busyRows()).toEqual([]);
      expect(cx().closed).toBe(true);
      expect(existsSync(tmpOf(1))).toBe(false);
      cx().late("turn/completed", { threadId: "T1", turn: { id: "U1", status: "interrupted", error: null } });
      expect(ai().phase).toBe("halt");
    });

    it("여는 중에 멈추면 뒤늦게 열린 프로세스를 바로 닫고 대화를 열지 않는다", async () => {
      let release: (c: Double) => void = () => {};
      make = () => new Promise<Double>((ok) => (release = ok)).then(remember);
      await start();
      await r.api.stopAi(0);
      expect(ai().phase).toBe("halt");
      release(server());
      await flush();
      expect(cx().closed).toBe(true);
      expect(cx().calls).toEqual([]);
    });

    it("멈춘 직후 다시 시키면 새 작업의 흐름에 옛 작업의 줄이 섞이지 않는다", async () => {
      make = () => Promise.resolve(remember(server(opened.length ? {} : { hold: ["skills/list"] })));
      await start("첫 일");
      const first = cx();
      await r.api.stopAi(0);
      await start("둘째 일");
      expect(opened).toHaveLength(2);
      expect(ai()).toMatchObject({ phase: "run", task: "둘째 일", flow: [] });
      first.late("item/completed", { threadId: "T1", turnId: "U1", item: say("old", "옛 말") });
      item(1, "completed", say("new", "새 말"));
      expect(flow()).toEqual([{ id: "new", kind: "say", text: "새 말" }]);
      expect(calls("thread/start", first)).toEqual([]);
      expect(first.closed).toBe(true);
      expect(existsSync(tmpOf(1))).toBe(false);
      expect(existsSync(tmpOf(2))).toBe(true);
    });

    it("끝남과 멈추기가 겹쳐도 다음 과정이 열리지 않는다", async () => {
      setting("u1", "all");
      await start();
      item(1, "completed", final("e1", "기획 끝"));
      ended(1);
      await r.api.stopAi(0);
      await flush();
      expect(threads()).toHaveLength(1);
      expect(ai().phase).toBe("halt");
      expect(cx().closed).toBe(true);
    });

    it("turn/start의 답보다 끝남이 먼저 와도 다음 과정으로 한 번만 가고 한도 타이머가 남지 않는다", async () => {
      make = () => Promise.resolve(remember(server({ early: [1] })));
      setting("u1", "all");
      await start("일");
      expect(ai()).toMatchObject({ phase: "run", at: 1 });
      expect(threads()).toHaveLength(2);
      expect(turnsOf()[1]!.input).toEqual([{ type: "text", text: "앞 과정(기획)의 결과:\n1 끝\n\n이번에 할 일:\n일" }]);
      await finishTurn(2, "설계 끝");
      expect(ai().phase).toBe("ask");
      await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS * 2);
      expect(ai().phase).toBe("ask");
    });

    it("끝난 작업이 뒤늦게 받은 알림은 버린다", async () => {
      await start();
      await finishTurn(1, "끝");
      cx().late("item/completed", { threadId: "T1", turnId: "U1", item: say("late", "늦은 말") });
      cx().late("turn/completed", { threadId: "T1", turn: { id: "U1", status: "failed", error: { message: "x" } } });
      expect(ai().phase).toBe("done");
      expect(flow().map((f) => f.id)).toEqual(["e1"]);
    });

    it("다른 대화 · 다른 턴의 알림은 흐름에 싣지 않는다", async () => {
      await start();
      cx().note("item/completed", { threadId: "T9", turnId: "U1", item: say("x1", "남의 대화") });
      cx().note("item/completed", { threadId: "T1", turnId: "U9", item: say("x2", "남의 턴") });
      cx().note("turn/completed", { threadId: "T1", turn: { id: "U9", status: "completed", error: null } });
      expect(flow()).toEqual([]);
      expect(ai().phase).toBe("run");
    });
  });

  describe("실패", () => {
    it.each([
      ["턴이 failed", "모델이 거절했어요"],
      ["턴이 failed(까닭 없음)", "일을 끝내지 못했어요"],
      ["프로세스가 죽음", "Codex가 꺼졌어요"],
    ])("%s → fail '%s', 도는 줄과 임시 폴더가 남지 않는다", async (how, why) => {
      await start();
      item(1, "started", ls("c1"));
      if (how === "프로세스가 죽음") cx().die();
      else ended(1, "failed", how === "턴이 failed" ? why : null);
      await flush();
      expect(ai()).toMatchObject({ phase: "fail", error: why });
      expect(busyRows()).toEqual([]);
      expect(existsSync(tmpOf(1))).toBe(false);
      expect(cx().closed).toBe(true);
    });

    it("20분 한도: interrupt를 보내고 fail, 뒤에 온 interrupted가 halt로 덮지 않는다", async () => {
      await start();
      item(1, "started", ls("c1"));
      await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS - 1);
      expect(ai().phase).toBe("run");
      await vi.advanceTimersByTimeAsync(1);
      expect(calls("turn/interrupt")).toEqual([{ threadId: "T1", turnId: "U1" }]);
      expect(ai()).toMatchObject({ phase: "fail", error: "시간이 넘어 멈췄어요" });
      cx().late("turn/completed", { threadId: "T1", turn: { id: "U1", status: "interrupted", error: null } });
      expect(ai()).toMatchObject({ phase: "fail", error: "시간이 넘어 멈췄어요" });
      expect(busyRows()).toEqual([]);
      expect(existsSync(tmpOf(1))).toBe(false);
    });

    it("물음을 기다리는 동안에는 한도가 흐르지 않는다", async () => {
      setting("u1", "implement");
      await start();
      await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS * 2);
      expect(ai().phase).toBe("ask");
      await r.api.answerAi(0, true);
      await flush();
      expect(threads()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS - 1);
      expect(ai().phase).toBe("run");
      await vi.advanceTimersByTimeAsync(1);
      expect(ai().phase).toBe("fail");
    });

    it("과정 사이에 물을 때도 한도가 흐르지 않는다", async () => {
      setting("u1", "all");
      await start();
      await finishTurn(1, "기획 끝");
      await finishTurn(2, "설계 끝");
      expect(ai().phase).toBe("ask");
      await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS * 2);
      expect(ai().phase).toBe("ask");
      expect(cx().closed).toBe(false);
    });

    it("Codex를 띄우지 못하면 fail '이 PC에 Codex가 없어요'", async () => {
      make = () => Promise.reject(new CodexMissing("이 PC에 Codex가 없어요"));
      await start();
      expect(ai()).toMatchObject({ phase: "fail", error: "이 PC에 Codex가 없어요" });
      expect(readdirSync(join(data, "ai"))).toEqual([]);
    });

    it("요청이 거절되면 fail과 그 오류 글", async () => {
      make = () => Promise.resolve(remember(server({ fail: ["thread/start"] })));
      await start();
      expect(ai()).toMatchObject({ phase: "fail", error: "failed: thread/start" });
      expect(cx().closed).toBe(true);
    });

    it("답이 오지 않으면 15초 뒤 fail 'Codex가 답하지 않아요'", async () => {
      make = () => Promise.resolve(remember(server({ hold: ["skills/list"] })));
      await start();
      await vi.advanceTimersByTimeAsync(15_000);
      expect(ai()).toMatchObject({ phase: "fail", error: "Codex가 답하지 않아요" });
      expect(cx().closed).toBe(true);
      expect(existsSync(tmpOf(1))).toBe(false);
    });

    it("흐름을 옮기다 던지면 그 작업만 fail로 끝난다", async () => {
      await start();
      const bad = { type: "agentMessage", id: "m1", phase: "commentary" };
      Object.defineProperty(bad, "text", {
        get() {
          throw new Error("모양이 틀렸어요");
        },
      });
      item(1, "completed", bad);
      expect(ai()).toMatchObject({ phase: "fail", error: "모양이 틀렸어요" });
      expect(cx().closed).toBe(true);
    });
  });

  it("두 큐브가 함께 돈다: 프로세스 둘, 임시 폴더 둘, 서로의 흐름이 섞이지 않는다", async () => {
    r.store.change((s) => {
      const b = s.cubes[1]!;
      b.mode = "ai";
      b.settings = [{ usage: "u2", stage: "plan" }];
      b.current = 0;
    });
    await start("A의 일");
    await r.api.startAi(1, "B의 일");
    await flush();
    const [ca, cb] = opened as [Double, Double];
    expect(opened).toHaveLength(2);
    expect([existsSync(tmpOf(1)), existsSync(tmpOf(2))]).toEqual([true, true]);
    expect(turnsOf(cb)[0]!.input).toEqual([{ type: "text", text: "B의 일" }]);
    item(1, "completed", say("a1", "A의 말"), ca);
    item(1, "completed", say("b1", "B의 말"), cb);
    expect(flow()).toEqual([{ id: "a1", kind: "say", text: "A의 말" }]);
    expect(r.cube(B).ai!.flow).toEqual([{ id: "b1", kind: "say", text: "B의 말" }]);
    await finishTurn(1, "A 끝", ca);
    expect([ai().phase, r.cube(B).ai!.phase]).toEqual(["done", "run"]);
    expect([ca.closed, cb.closed]).toEqual([true, false]);
    expect([existsSync(tmpOf(1)), existsSync(tmpOf(2))]).toEqual([false, true]);
  });

  describe("지금 줄", () => {
    // 지우기 전에 쥐어 둔 과정 본문(지운 뒤에는 스냅샷에 없다)
    let md0: Record<string, string> = {};
    beforeEach(() => {
      md0 = Object.fromEntries(["plan", "design", "implement", "review"].map((k) => [k, md("u1", k)]));
    });

    it.each([
      ["다른 프리셋으로", { usage: "u2", stage: "plan" }],
      ["같은 프리셋의 다른 범위로", { usage: "u1", stage: "all" }],
    ])("끝난 작업이 있는 큐브의 지금 줄을 %s 바꾸면 작업이 지워진다", async (_, other) => {
      r.store.change((s) => void s.cubes[0]!.settings.push(other));
      await start();
      await finishTurn(1, "끝");
      expect(ai().phase).toBe("done");
      r.store.change((s) => void (s.cubes[0]!.current = 1));
      expect(a().ai).toBeUndefined();
    });

    it("끝난 작업은 지금 줄이 그대로면 다른 변경(세기 · 배터리 · 자리)으로 지워지지 않는다", async () => {
      await start();
      await finishTurn(1, "끝");
      r.store.change((s) => void (s.cubes[0]!.effort = 2));
      r.pad.send("diag", { id: A, battPct: 50 });
      r.pad.send("cube", { id: A, xy: [60, 70] });
      expect([a().effort, a().battPct, a().xy]).toEqual([2, 50, [60, 70]]);
      expect(ai()).toMatchObject({ phase: "done", flow: [{ id: "e1", kind: "end", text: "끝" }] });
    });

    it("도는 작업은 지금 줄이 바뀌어도 끝까지 가고 끝난 모습이 남는다. 그 뒤 다른 줄로 바뀌면 지운다", async () => {
      r.store.change((s) => void s.cubes[0]!.settings.push({ usage: "u2", stage: "plan" }));
      await start();
      r.store.change((s) => void (s.cubes[0]!.current = 1));
      expect(ai().phase).toBe("run");
      await finishTurn(1, "끝");
      expect(ai()).toMatchObject({ phase: "done", flow: [{ id: "e1", kind: "end", text: "끝" }] });
      r.store.change((s) => void (s.cubes[0]!.current = 0)); // 작업의 줄로 돌아오면 그대로
      expect(ai().phase).toBe("done");
      r.store.change((s) => void (s.cubes[0]!.current = 1));
      expect(a().ai).toBeUndefined();
      expect(phases).toEqual([undefined, "run", "done", undefined]);
    });

    it.each([
      ["전환 목록에서 빼도", (r: Awaited<ReturnType<typeof rig>>) => r.api.removeCubeSetting(0, "u1")],
      ["프리셋을 지워도", (r: Awaited<ReturnType<typeof rig>>) => r.api.deleteUsage("u1")],
    ])("도는 중에 %s 끝까지 가고 끝난 모습이 남는다. 다음 줄 바꿈에 지워지고 새로 시킬 수 있다", async (_, drop) => {
      setting("u1", "all");
      await start();
      await drop(r);
      expect(a().settings).toEqual([]);
      expect(ai().phase).toBe("run");
      for (const k of [1, 2]) await finishTurn(k, `${k} 끝`);
      await r.api.answerAi(0, true);
      await flush();
      await finishTurn(3, "3 끝");
      item(4, "completed", say("m4", "검토할게요"));
      await finishTurn(4, "4 끝");
      expect(threads().map((x) => x.developerInstructions)).toEqual(
        ["plan", "design", "implement", "review"].map(
          (k) =>
            `일하는 태도: 타입 안전성, 작은 단위로, 기존 규칙 존중\n\n${md0[k]}\n\n이번 단계에서는 스킬을 사용하지 않는다.`,
        ),
      );
      // 끝난 모습(done · 흐름 · 마지막 답)이 스냅샷에 남는다
      expect(phases).toEqual([undefined, "run", "ask", "run", "done"]);
      expect(ai()).toMatchObject({ phase: "done", at: 3 });
      expect(flow().slice(-2)).toEqual([
        { id: "m4", kind: "say", text: "검토할게요" },
        { id: "e4", kind: "end", text: "4 끝" },
      ]);
      r.pad.send("diag", { id: A, battPct: 50 });
      expect(ai().phase).toBe("done");
      // 다음에 지금 줄이 바뀌면 지우고, 그 줄로 새 작업을 시킬 수 있다
      await r.api.addCubeSetting(0, { usage: "u2", stage: "plan" });
      expect(a().ai).toBeUndefined();
      await start("새 일");
      expect(opened).toHaveLength(2);
      expect(ai()).toMatchObject({ phase: "run", task: "새 일", usage: "u2", stage: "plan", flow: [] });
    });

    it("도는 중에 전환 목록에서 빼고 실패해도 실패 모습이 남는다", async () => {
      await start();
      await r.api.removeCubeSetting(0, "u1");
      item(1, "completed", say("m1", "볼게요"));
      ended(1, "failed", "모델이 거절했어요");
      await flush();
      expect(ai()).toMatchObject({
        phase: "fail",
        error: "모델이 거절했어요",
        flow: [{ id: "m1", kind: "say", text: "볼게요" }],
      });
      r.pad.send("diag", { id: A, battPct: 50 });
      expect(ai().phase).toBe("fail");
    });
  });

  describe("큐브가 조건을 잃음", () => {
    it.each([
      ["패드에서 빼면", () => r.pad.send("cube", { id: A, xy: null })],
      ["창 모드로 바꾸면", () => r.api.setMode(0, "window")],
      ["등록을 해제하면", () => r.api.unregisterCube(0)],
    ])("도는 중에 %s 프로세스가 닫히고 작업이 지워진다", async (_, go) => {
      await start();
      item(1, "started", ls("c1"));
      await go();
      await flush();
      expect(r.store.get().cubes.find((c) => c.mac4 === A)?.ai).toBeUndefined();
      expect(cx().closed).toBe(true);
      expect(existsSync(tmpOf(1))).toBe(false);
    });

    it("등록 해제 뒤 그 슬롯에 다른 큐브가 등록돼도 옛 작업이 새 큐브의 상태를 건드리지 않는다", async () => {
      await start();
      const old = cx();
      const cube = structuredClone(a());
      delete cube.ai;
      await r.api.unregisterCube(0);
      r.store.change((s) => {
        s.cubes.push({ ...cube, mac4: "NE:W0", name: "A" });
        s.cubes.sort((x, y) => x.slot - y.slot);
      });
      await r.api.startAi(0, "새 일");
      await flush();
      old.late("item/completed", { threadId: "T1", turnId: "U1", item: say("old", "옛 말") });
      old.late("turn/completed", {
        threadId: "T1",
        turn: { id: "U1", status: "failed", error: { message: "옛 실패" } },
      });
      const now = r.store.get().cubes.find((c) => c.slot === 0)!;
      expect(now.mac4).toBe("NE:W0");
      expect(now.ai).toMatchObject({ phase: "run", task: "새 일", flow: [] });
    });

    it("실행기는 설정이 아니라 작업에 담긴 폴더(Cube.ai.workDir)로 연다", async () => {
      // 시작 직후 실행기가 쥐기 전에 설정의 폴더를 바꾼다
      const start0 = exec.start.bind(exec);
      exec.start = (slot) => {
        r.store.change((s) => (s.settings.prefs.workDir = "/elsewhere"));
        start0(slot);
      };
      await start();
      expect(ai().workDir).toBe(work);
      expect(threads().map((x) => x.cwd)).toEqual([work]);
      expect(calls("skills/list")).toEqual([{ cwds: [work], forceReload: true }]);
    });

    it("도는 중에 작업 폴더를 바꿔도 다음 과정은 처음의 폴더로 열린다", async () => {
      setting("u1", "all");
      await start();
      await r.api.setPrefs({ workDir: freshDir("other") });
      await finishTurn(1, "기획 끝");
      expect(threads().map((x) => x.cwd)).toEqual([work, work]);
      expect(calls("skills/list")).toEqual([
        { cwds: [work], forceReload: true },
        { cwds: [work], forceReload: true },
      ]);
    });
  });

  it("stopAll(): 도는 작업의 프로세스를 바로 죽이고 halt", async () => {
    await start();
    const killed: string[] = [];
    const c = cx();
    const kill = c.kill;
    c.kill = () => (killed.push("kill"), kill());
    exec.stopAll();
    expect(killed).toEqual(["kill"]);
    expect(ai().phase).toBe("halt");
    expect(existsSync(tmpOf(1))).toBe(false);
  });
});

// ---- 끝에서 끝까지: 가짜 서버 자식 프로세스와 진짜 시계

describe("실행기(가짜 서버 자식)", () => {
  const FAKE = fileURLToPath(new URL("./fakeCodex.mjs", import.meta.url));
  let base: string;
  let data: string;
  let work: string;
  let exec: AiExec;
  let opened: Codex[];
  let n: number;

  // 프로세스마다 시나리오 · 기록 파일을 따로 둔다(scn-1.json · log-1.jsonl …). 함수면 프로세스를 열 때 부른다
  const open = async (scns: (object | (() => object))[]) => {
    const k = ++n;
    const scn = scns[k - 1];
    writeFileSync(
      join(base, `scn-${k}.json`),
      JSON.stringify({ account: null, ...(typeof scn === "function" ? scn() : scn) }),
    );
    const c = await openCodex({
      cmd: findCodex({ path: FAKE, platform: process.platform, env: process.env, exists: existsSync }),
      home: base,
      extra: { FAKE_CODEX: join(base, `scn-${k}.json`), FAKE_CODEX_LOG: join(base, `log-${k}.jsonl`) },
    });
    opened.push(c);
    return c;
  };
  const log = (k: number) =>
    readFileSync(join(base, `log-${k}.jsonl`), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { method?: string; params?: Record<string, unknown>; pid?: number });
  const sent = (k: number, method: string) =>
    log(k)
      .filter((l) => l.method === method)
      .map((l) => l.params);
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  // 조건이 참이 될 때까지 10 ms마다 본다(진짜 시계)
  const until = (ok: () => boolean, ms = 4000) =>
    new Promise<void>((done, fail) => {
      const end = Date.now() + ms;
      const tick = setInterval(() => {
        if (ok()) done();
        else if (Date.now() > end) fail(new Error("기다리다 시간이 넘었어요"));
        else return;
        clearInterval(tick);
      }, 10);
    });
  const within = (p: Promise<unknown>, ms: number) =>
    Promise.race([p, new Promise((_, fail) => setTimeout(() => fail(new Error("시간이 넘었어요")), ms))]);

  beforeEach(() => {
    base = freshDir("e2e");
    data = join(base, "data");
    mkdirSync(data);
    work = freshDir("e2e-work");
    opened = [];
    n = 0;
  });
  afterEach(async () => {
    exec.stopAll();
    await Promise.all(opened.map((c) => c.exited));
  });

  const ready = async (scns: (object | (() => object))[]) => {
    const r = await rig(
      {},
      {
        exec: (store) =>
          (exec = createAiExec({
            store,
            dataDir: data,
            open: () => open(scns),
            frames: () => DEFAULT_FRAMES,
            skillVersion: () => 1,
          })),
      },
    );
    r.store.change((s) => {
      s.settings.prefs.workDir = work;
      for (const c of s.cubes.slice(0, 2)) {
        c.mode = "ai";
        c.settings = [{ usage: "u1", stage: "plan" }];
        c.current = 0;
      }
    });
    return r;
  };

  it("읽기 과정 하나와 스스로 부른 스킬: done, 프로세스가 끝나고 임시 폴더가 없다", async () => {
    mkdirSync(join(data, "skills", "k-good"), { recursive: true });
    writeFileSync(join(data, "skills", "k-good", "SKILL.md"), "---\nname: good-skill\ndescription: 견본\n---\n본문\n");
    let tmp = "";
    const ev = (ms: number, method: string, it: object) => [ms, method, { threadId: "T1", turnId: "U1", item: it }];
    // 작업의 임시 폴더는 이름이 정해져 있지 않아, 프로세스를 열 때(폴더를 만든 뒤) 읽는 경로를 짓는다
    const r = await ready([
      () => {
        tmp = join(data, "ai", readdirSync(join(data, "ai"))[0]!);
        const file = join(realpathSync(tmp), "k-good", "SKILL.md");
        return {
          turns: [
            {
              events: [
                ev(5, "item/completed", say("m1", "볼게요")),
                ev(5, "item/started", readOf("c1", file)),
                ev(5, "item/completed", readOf("c1", file)),
                ev(5, "item/completed", final("m2", "끝났어요")),
              ],
              end: "completed",
            },
          ],
        };
      },
    ]);
    r.store.change((s) => {
      s.usages.find((u) => u.id === "u1")!.stages[0]!.skills = ["k-good"];
      s.skills = [
        {
          id: "k-good",
          name: "good-skill",
          desc: "",
          source: "pc",
          url: null,
          installed: true,
          access: "read",
          license: null,
          version: 0,
        },
      ];
    });
    await r.api.startAi(0, "요약해 줘");
    const a = () => r.cube(A).ai as AiRun;
    await until(() => a().phase === "done");
    expect(a().flow).toEqual<AiFlow[]>([
      { id: "m1", kind: "say", text: "볼게요" },
      { id: "c1", kind: "skill", skill: "k-good", by: "self", busy: false },
      { id: "m2", kind: "end", text: "끝났어요" },
    ]);
    await within(opened[0]!.exited, 3000);
    expect(existsSync(tmp)).toBe(false);
    expect(sent(1, "skills/extraRoots/set")).toEqual([{ extraRoots: [tmp] }]);
    expect(sent(1, "thread/start")).toEqual([
      expect.objectContaining({ cwd: work, sandbox: "read-only", approvalPolicy: "never", ephemeral: true }),
    ]);
    expect(sent(1, "turn/start")).toEqual([{ threadId: "T1", input: [{ type: "text", text: "요약해 줘" }] }]);
  });

  it("stopAll() 뒤 살아 있는 프로세스가 없다(stdin이 닫혀도 안 죽는 자식 포함)", async () => {
    const r = await ready([
      {
        linger: true,
        turns: [
          {
            events: [[5, "item/completed", { threadId: "T1", turnId: "U1", item: final("e", "끝") }]],
            end: "completed",
          },
        ],
      },
      { linger: true, turns: [{ events: [], end: "hang" }] },
    ]);
    await r.api.startAi(0, "A의 일");
    await until(() => r.cube(A).ai?.phase === "done");
    await r.api.startAi(1, "B의 일");
    await until(() => existsSync(join(base, "log-2.jsonl")) && sent(2, "turn/start").length === 1);
    const pids = [1, 2].map((k) => log(k)[0]!.pid!);
    expect(pids.map(alive)).toEqual([true, true]); // A는 닫혔지만(stdin) 아직 살아 있다
    exec.stopAll();
    await within(Promise.all(opened.map((c) => c.exited)), 1000);
    expect(pids.map(alive)).toEqual([false, false]);
    expect(r.cube(B).ai!.phase).toBe("halt");
  });
});
