import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  runMd,
  reviewedRunMd,
  safeId,
  DEFAULT_STAGE_MINUTES,
  cubeModelEffort,
  type PresetSettings,
  stopAi,
  stageCheckpoint,
  type AiFileChange,
  type AiFlow,
  type AiRun,
  type AiAttachment,
  type AiStageRef,
  type Cube,
  type LibFrame,
  type Slot,
} from "@cubespace/protocol";
import { recoverAiFiles } from "./aiFileRecovery";
import { attachmentInput, prepareAiFiles, type PreparedAiFiles } from "./aiAttachments";
import { listAiModels } from "./aiModels";
import { CHANGES_MAX, flowOf, skillReads, TEXT_MAX } from "./aiFlow";
import { CodexMissing, type Codex } from "./codex";
import type { Store } from "./store";

// 큐브의 AI 작업을 Codex 서버 프로세스로 돌린다.
// 작업 하나에 프로세스 하나, 과정마다 새 대화. 끝내는 길은 finish 하나이고, 끝난 작업이 뒤늦게 받은 알림 · 열림은 버린다.
// 언제 시작 · 잇기 · 멈추기를 부를지는 aiRun.ts가 스냅샷의 작업 상태를 보고 정한다.

export const STAGE_LIMIT_MS = DEFAULT_STAGE_MINUTES * 60_000; // 과정 하나의 한도(물음을 기다리는 시간은 빼고)
export const FLOW_MAX = 200; // 흐름 줄 수
export const HANDOFF_MAX = 32_000; // 다음 과정 입력에 넘기는 앞 과정의 마지막 답

const ASK = "파일을 고쳐도 될까요?";
const UNDONE = "일을 끝내지 못했어요";

export type AiExec = {
  prepareAttachments?(slot: Slot, files: AiAttachment[], workDir: string): void;
  start(slot: Slot): void;
  answered(slot: Slot, yes: boolean): void;
  stop(slot: Slot): void;
  stopAll(): void;
};

type Stage = AiStageRef & { md: string };
type Loaded = { id: string; name: string; path: string }; // Codex가 목록에 올린 임시 폴더의 스킬
type Job = {
  slot: Slot;
  mac4: string;
  task: string;
  defaultGuide?: string;
  workDir: string;
  attachments?: PreparedAiFiles;
  settings?: PresetSettings;
  override?: AiRun["override"];
  webSearch: boolean;
  priorities: string[];
  stages: Stage[]; // 시작할 때 복사해 쥔다: 도는 중에 프리셋 · 작업 폴더가 바뀌어도 그대로 간다
  tmp: string | null; // 이 작업이 만든 스킬 임시 폴더(프로세스를 열기 전에 만든다)
  at: number;
  over: boolean;
  codex: Codex | null;
  off?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  resume?: () => void; // 물음의 답을 기다리는 중
  thread: string | null;
  turn: string | null;
  ctx: { skillFiles: Map<string, string>; called: Set<string>; workDir: string };
  files: Map<string, AiFileChange["kind"]>; // 작업 전체에서 고친 파일(경로 기준, 마지막 종류가 이긴다)
  versions: Map<string, number>; // 이번 과정에 복사한 스킬의 복사할 때 판
  said?: string; // 이번 과정의 마지막 중간 말 · 마지막 답(화면용으로 자르지 않은 것)
  answer?: string;
  last: string; // 앞 과정의 마지막 답
};

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const why = (e: unknown) => (e instanceof Error && e.message) || UNDONE;
const items = (x: unknown, key: string): unknown[] => (isObj(x) && Array.isArray(x[key]) ? x[key] : []);

// 폴더 안의 보통 파일과 폴더만 복사한다(링크는 따라가지 않는다)
function copyTree(src: string, dst: string) {
  mkdirSync(dst);
  for (const e of readdirSync(src, { withFileTypes: true })) {
    if (e.isDirectory()) copyTree(join(src, e.name), join(dst, e.name));
    else if (e.isFile()) copyFileSync(join(src, e.name), join(dst, e.name));
  }
}
const lstat = (p: string) => lstatSync(p, { throwIfNoEntry: false });

// 기본 모델이 받는 세기 목록에서 보통(1)이면 주지 않고, 낮음 · 높음은 기본값 바로 앞 · 뒤 것. 모르면 주지 않는다
async function effortOf(codex: Codex, level: 0 | 1 | 2, model?: string): Promise<string | undefined> {
  if (level === 1) return undefined;
  try {
    const catalog = await listAiModels(codex);
    const m = catalog.find((entry) => (model ? entry.model === model : entry.isDefault));
    return cubeModelEffort(m, level);
  } catch {
    return undefined;
  }
}

// 같은 id의 줄은 바꾸고 없으면 덧붙인다. 넘치면 접힌 앞 과정이 아닌 가장 오래된 줄부터 버린다
function put(flow: AiFlow[], row: AiFlow) {
  const i = flow.findIndex((f) => f.id === row.id);
  if (i >= 0) flow[i] = row;
  else flow.push(row);
  while (flow.length > FLOW_MAX) {
    const k = flow.findIndex((f) => f.kind !== "prev");
    if (k < 0) break;
    flow.splice(k, 1);
  }
}

export function createAiExec(o: {
  store: Store;
  dataDir: string;
  open: () => Promise<Codex>;
  stageResult?: (id: string, at: number, result: string) => void;
  frames: () => LibFrame[]; // 지금 틀(지시문 포함). 작업을 시작할 때 읽는다
  skillVersion: (id: string) => number | null; // 설치된 스킬 사본의 판
}): AiExec {
  const jobs = new Map<Slot, Job>(); // 슬롯마다 지금 도는 작업
  recoverAiFiles(o.dataDir);
  const pendingFiles = new Map<Slot, PreparedAiFiles>();
  const live = new Set<Codex>(); // 아직 끝나지 않은 프로세스(닫은 뒤 끝나기를 기다리는 것 포함)

  const cubeOf = (job: Job) => o.store.get().cubes.find((c) => c.slot === job.slot && c.mac4 === job.mac4);

  // 그 큐브에 작업이 있을 때만 고친다(슬롯이 비었거나 다른 큐브가 들어왔으면 건드리지 않는다)
  function write(job: Job, fn: (a: AiRun, c: Cube) => void) {
    if (!cubeOf(job)?.ai) return;
    o.store.change((s) => {
      const c = s.cubes.find((x) => x.slot === job.slot)!;
      fn(c.ai!, c);
    });
  }
  const edit = (job: Job, fn: (a: AiRun, c: Cube) => void) => {
    if (jobs.get(job.slot) === job) write(job, fn);
  };

  const interrupt = (job: Job) => {
    if (job.codex && job.thread && job.turn)
      void job.codex.call("turn/interrupt", { threadId: job.thread, turnId: job.turn }).catch(() => {});
  };

  function finish(job: Job, phase: "done" | "halt" | "fail", error?: string) {
    if (job.over) return;
    job.over = true;
    const mine = jobs.get(job.slot) === job;
    if (mine) jobs.delete(job.slot);
    clearTimeout(job.timer);
    job.off?.();
    job.resume?.();
    job.codex?.close();
    try {
      job.attachments?.remove();
      if (job.tmp) rmSync(job.tmp, { recursive: true, force: true });
    } catch {
      // 못 지워도 다음 작업은 새 이름의 폴더를 쓴다
    }
    if (!mine) return;
    write(job, (a, c) => {
      for (const f of a.flow) if ("busy" in f) f.busy = false;
      if (phase === "halt") return stopAi(c); // 멈추기는 stopAi가 이미 썼다. Codex가 스스로 멈춘 것만 여기서 쓴다
      if (a.phase !== "run" && a.phase !== "ask") return;
      delete a.ask;
      a.phase = phase;
      a.endedAt = Date.now();
      if (error !== undefined) a.error = error.slice(0, TEXT_MAX);
    });
  }

  // 작업마다 <데이터 폴더>/ai 안에 새 이름의 폴더를 만든다. ai가 링크(Windows 연결점 포함)면 그 너머에 쓰거나
  // 지우지 않게 아무것도 지우지 않고 실패한다
  function makeTmp(): string {
    const root = resolve(o.dataDir, "ai");
    try {
      mkdirSync(root, { recursive: true });
      if (!lstat(root)?.isDirectory()) throw new Error("not a directory");
      return mkdtempSync(join(root, "run-"));
    } catch {
      throw new Error("작업 폴더를 준비하지 못했어요");
    }
  }

  // 과정의 받은 스킬만 이 작업의 임시 폴더에 복사한다(앞 과정의 것은 비운다): 한 조각짜리 안전한 id · 스냅샷에 받음으로
  // 있음 · <데이터 폴더>/skills/<id>가 링크가 아닌 폴더이고 그 안의 SKILL.md가 보통 파일인 것. 복사한 id를 돌려준다
  function copySkills(job: Job, tmp: string, st: Stage): string[] {
    for (const name of readdirSync(tmp)) rmSync(join(tmp, name), { recursive: true, force: true });
    const snapshot = o.store.get();
    const installed = new Set(
      snapshot.skills
        .filter((k) => k.installed && k.state !== "revoked" && !snapshot.settings.prefs.blockedSkills.includes(k.id))
        .map((k) => k.id),
    );
    const out: string[] = [];
    job.versions = new Map();
    for (const id of new Set(st.skills)) {
      if (!safeId(id) || !installed.has(id)) continue;
      const src = join(o.dataDir, "skills", id);
      if (!lstat(src)?.isDirectory() || !lstat(join(src, "SKILL.md"))?.isFile()) continue;
      copyTree(src, join(tmp, id));
      // 복사한 뒤 사본이 새 판이 돼도 Codex가 읽는 것은 이 복사본이라 지금 판을 잡아 둔다
      const v = o.skillVersion(id);
      if (v !== null) job.versions.set(id, v);
      out.push(id);
    }
    return out;
  }

  // skills/list에서 실제 경로가 임시 폴더의 <id>/SKILL.md와 같은 것만 추린다
  function loaded(job: Job, tmp: string, copied: string[], list: unknown): Loaded[] {
    const files = new Map(copied.map((id) => [realpathSync(join(tmp, id, "SKILL.md")), id]));
    const out: Loaded[] = [];
    for (const d of items(list, "data"))
      for (const k of items(d, "skills")) {
        if (!isObj(k) || typeof k.path !== "string") continue;
        let real: string;
        try {
          real = realpathSync(k.path);
        } catch {
          continue;
        }
        const id = files.get(real);
        if (id !== undefined && !out.some((x) => x.id === id))
          out.push({ id, name: typeof k.name === "string" ? k.name : id, path: k.path });
      }
    for (const k of out) files.set(k.path, k.id); // Codex가 읽을 때 쓰는 경로도 같은 스킬로 본다
    job.ctx.skillFiles = files;
    return out;
  }

  function onNote(job: Job, method: string, params: unknown) {
    if (job.over || job.thread === null || !isObj(params) || params.threadId !== job.thread) return;
    if (method === "item/started" || method === "item/completed") {
      if (job.turn !== null && params.turnId !== job.turn) return;
      const done = method === "item/completed";
      const it = params.item;
      if (done && isObj(it) && it.type === "agentMessage" && typeof it.text === "string" && it.text.trim()) {
        if (it.phase === "final_answer") job.answer = it.text;
        else job.said = it.text;
      }
      const row = flowOf(it, done ? "completed" : "started", job.ctx);
      if (row) edit(job, (a) => put(a.flow, row));
      // 흐름 줄은 단계가 넘어가거나 줄 상한에서 사라지므로 고친 파일은 완료될 때마다 따로 쌓아 곧바로 쓴다
      // 실패하거나 거절된 패치는 파일을 바꾸지 않았으므로 고친 파일에 넣지 않는다
      if (done && isObj(it) && it.status === "completed" && row?.kind === "act" && row.changes?.length) {
        for (const c of row.changes) {
          job.files.delete(c.path);
          job.files.set(c.path, c.kind);
        }
        const all = [...job.files].slice(-CHANGES_MAX).map(([path, kind]) => ({ path, kind }));
        edit(job, (a) => (a.files = all));
      }
      // 흐름 줄은 잘리므로 평가할 스킬은 따로 모은다(목록 스킬만, 처음 읽은 차례로).
      // 읽기 명령이 성공으로 끝났을 때만 센다: 시작만 했거나 실패한 읽기는 Codex가 내용을 보지 못했다
      const ok = done && isObj(it) && it.status === "completed" && (it.exitCode ?? 0) === 0;
      const read = ok ? skillReads(it, job.ctx.skillFiles).filter((id) => job.versions.has(id)) : [];
      if (read.length)
        edit(job, (a) => {
          for (const id of read) {
            const listed = o.store.get().skills.some((k) => k.id === id && k.source === "list");
            if (listed && !a.read.some((x) => x.id === id)) a.read.push({ id, version: job.versions.get(id)! });
          }
        });
    } else if (method === "turn/completed") {
      const turn = isObj(params.turn) ? params.turn : {};
      if (job.turn !== null && turn.id !== job.turn) return;
      if (turn.status === "completed") next(job);
      else if (turn.status === "failed") {
        const m = isObj(turn.error) ? turn.error.message : undefined;
        finish(job, "fail", typeof m === "string" ? m : UNDONE);
      } else if (turn.status === "interrupted") finish(job, "halt");
    }
  }

  // 과정 하나가 끝났다: 다음 과정이 있으면 흐름을 접고 넘어가고, 없으면 끝낸다
  function next(job: Job) {
    clearTimeout(job.timer);
    const title = job.stages[job.at]!.title;
    const answer = (job.answer ?? job.said ?? "").slice(0, HANDOFF_MAX);
    const id = cubeOf(job)?.ai?.id;
    // 기록을 못 남겨도 작업은 이어 간다(기록은 보조라 작업을 멈출 이유가 아니다)
    if (id)
      try {
        o.stageResult?.(id, job.at, job.answer ?? job.said ?? "");
      } catch (e) {
        console.error((e as Error).message);
      }
    const more = job.at + 1 < job.stages.length;
    job.thread = job.turn = null;
    job.answer = job.said = undefined;
    edit(job, (a) => {
      if (!a.flow.some((f) => f.kind === "end")) {
        const i = a.flow.findLastIndex((f) => f.kind === "say");
        const say = a.flow[i];
        if (say?.kind === "say") a.flow[i] = { id: say.id, kind: "end", text: say.text };
      }
      if (more) {
        a.flow = [
          ...a.flow.filter((f) => f.kind === "prev"),
          { id: `prev-${job.at}`, kind: "prev", text: title, ...(answer && { result: answer.slice(0, TEXT_MAX) }) },
        ];
        a.at = job.at + 1;
      }
    });
    if (!more) return finish(job, "done");
    job.last = answer;
    job.at += 1;
    void stage(job);
  }

  async function waitForAnswer(job: Job, prompt: (a: AiRun) => NonNullable<AiRun["ask"]>) {
    await new Promise<void>((resume) => {
      job.resume = resume;
      edit(job, (a) => {
        a.phase = "ask";
        a.ask = prompt(a);
      });
    });
    job.resume = undefined;
  }

  // 과정 하나를 연다: (쓰기면) 묻기 → (처음이면) 프로세스 열기 → 스킬 → 세기 → 대화 · 턴
  async function stage(job: Job) {
    const at = job.at;
    const st = job.stages[at]!;
    const gone = () => job.over || job.at !== at;
    try {
      if (at > 0 && cubeOf(job)?.ai?.progression === "review") {
        await waitForAnswer(job, stageCheckpoint);
        if (gone()) return;
      }
      if (st.access === "write" && !cubeOf(job)?.ai?.asked) {
        await waitForAnswer(job, () => ({ q: ASK, d: `${st.title}: ${job.task.slice(0, 80)}` }));
        if (gone()) return;
      }
      if (!job.codex) {
        job.tmp = makeTmp();
        let codex: Codex;
        try {
          codex = await o.open();
        } catch (e) {
          return finish(job, "fail", e instanceof CodexMissing ? "이 PC에 Codex가 없어요" : why(e));
        }
        live.add(codex);
        void codex.exited.then(() => live.delete(codex));
        if (job.over) return codex.close();
        job.codex = codex;
        // 듣는 함수의 오류는 transport가 삼키므로 여기서 그 작업을 끝낸다(한도까지 매달리지 않게)
        job.off = codex.onNote((method, params) => {
          try {
            onNote(job, method, params);
          } catch (e) {
            finish(job, "fail", why(e));
          }
        });
        void codex.exited.then(() => finish(job, "fail", "Codex가 꺼졌어요"));
      }
      const codex = job.codex;
      const tmp = job.tmp!;
      const copied = copySkills(job, tmp, st);
      await codex.call("skills/extraRoots/set", { extraRoots: [tmp] });
      if (gone()) return;
      const list = await codex.call("skills/list", { cwds: [job.workDir], forceReload: true });
      if (gone()) return;
      const skills = loaded(job, tmp, copied, list);
      const asked = new Set([...job.task.matchAll(/\$([\w.-]+)/g)].map((m) => m[1]));
      const called = skills.filter((k) => asked.has(k.name) || asked.has(k.id));
      job.ctx.called = new Set(called.map((k) => k.id));
      // 이번 실행에 고른 값 → 단계 값 → 프리셋 값 → 큐브 세기 순. 모델을 먼저 정해 세기 계산과 대화가 같은 모델을 쓴다
      const model = job.override?.model ?? st.model ?? job.settings?.model;
      const effort =
        job.override?.effort ??
        st.effort ??
        job.settings?.effort ??
        (await effortOf(codex, cubeOf(job)?.effort ?? 1, model));
      if (gone()) return;
      const skillGuide = skills.length
        ? "이번 단계에서는 아래 목록에서 스킬을 선택한다. 할 일에 적힌 사용 조건을 먼저 확인하고 해당 작업에 필요할 때만 사용한다.\n" +
          skills.map((k) => `- ${k.name} (${k.id})`).join("\n")
        : "이번 단계에서는 스킬을 사용하지 않는다.";
      const t = await codex.call("thread/start", {
        cwd: job.workDir,
        config: {
          web_search: job.webSearch ? "cached" : "disabled",
          ...(job.attachments && {
            sandbox_workspace_write: { exclude_tmpdir_env_var: true, exclude_slash_tmp: true },
          }),
        },
        ...(model && { model }),
        sandbox: st.access === "read" ? "read-only" : "workspace-write",
        approvalPolicy: "never",
        developerInstructions: [
          job.priorities.length ? `일하는 태도: ${job.priorities.join(", ")}` : "",
          // 저장할 때 만든 스킬 목록은 아래에서 이번 실행에 실제로 불러온 목록으로 대체한다.
          st.md.replace(/\n\n## 사용할 수 있는 스킬(?:\n- [^\n]+)+/g, ""),
          skillGuide,
        ]
          .filter(Boolean)
          .join("\n\n"),
        ephemeral: true, // 할 일 · 답이 든 대화 기록을 codex-home에 남기지 않는다
      });
      if (gone()) return;
      const threadId = isObj(t) && isObj(t.thread) ? t.thread.id : undefined;
      if (typeof threadId !== "string") throw new Error("Codex가 대화를 열지 못했어요");
      job.thread = threadId;
      const ahead = cubeOf(job)?.ai?.context;
      const text =
        at === 0
          ? ahead
            ? `${ahead}\n\n${job.task}`
            : job.task
          : `앞 과정(${job.stages[at - 1]!.title})의 결과:\n${job.last}\n\n이번에 할 일:\n${job.task}`;
      const input = [
        ...(job.defaultGuide ? [{ type: "text", text: `사용자의 기본 작업 지침:\n${job.defaultGuide}` }] : []),
        { type: "text", text },
        ...attachmentInput(job.attachments),
        ...called.map((k) => ({ type: "skill", name: k.name, path: k.path })),
      ];
      const u = await codex.call("turn/start", {
        threadId,
        input,
        ...(effort !== undefined && { effort }),
        ...(job.attachments &&
          st.access === "write" && {
            sandboxPolicy: {
              type: "workspaceWrite",
              writableRoots: [],
              excludeTmpdirEnvVar: true,
              excludeSlashTmp: true,
            },
          }),
      });
      if (gone()) return;
      const turnId = isObj(u) && isObj(u.turn) ? u.turn.id : undefined;
      if (typeof turnId !== "string") throw new Error("Codex가 일을 시작하지 못했어요");
      job.turn = turnId;
      job.timer = setTimeout(
        () => {
          interrupt(job);
          finish(job, "fail", "시간이 넘어 멈췄어요");
        },
        job.settings?.stageMinutes ? job.settings.stageMinutes * 60_000 : STAGE_LIMIT_MS,
      );
    } catch (e) {
      if (!gone()) finish(job, "fail", why(e));
    }
  }

  return {
    prepareAttachments(slot, files, workDir) {
      const next = prepareAiFiles(o.dataDir, workDir, files);
      pendingFiles.get(slot)?.remove(); // 쓰이지 않은 앞 사본이 다음 작업에 섞이지 않게 지운다
      pendingFiles.set(slot, next);
    },
    // 시작할 때 스냅샷의 과정 · 할 일 · 작업 폴더와 프리셋의 태도를 복사해 쥐고, 과정 본문은 지금 틀의 지시문으로 모두 만들어 둔다.
    // 그래서 도는 중에 틀이 바뀌어도 이 작업의 다음 과정은 시작 때 지시문으로 간다
    start(slot) {
      const s = o.store.get();
      const c = s.cubes.find((x) => x.slot === slot);
      const a = c?.ai;
      if (!c || a?.phase !== "run") {
        pendingFiles.get(slot)?.remove();
        pendingFiles.delete(slot);
        return;
      }
      const old = jobs.get(slot);
      if (old) {
        jobs.delete(slot); // 옛 작업이 새 작업의 상태를 쓰지 않게 먼저 뗀다
        finish(old, "halt");
      }
      const u = s.usages.find((x) => x.id === a.usage);
      const frame = o.frames().find((f) => f.id === a.frame);
      const mds = a.stages.map((x) => {
        const st = u?.stages.find((y) => y.key === x.key);
        if (!frame || !st) return null;
        return u?.customStages ? reviewedRunMd(frame, st) : runMd(frame, st);
      });
      const attachments = pendingFiles.get(slot);
      const job: Job = {
        slot,
        mac4: c.mac4,
        task: a.task,
        attachments,
        defaultGuide: s.defaultGuide?.body,
        settings: a.runSettings,
        override: a.override,
        webSearch: a.runSettings?.webSearch ?? s.settings.prefs.webTools,
        workDir: attachments?.workDir ?? a.workDir, // 시킬 때 작업에 담긴 폴더(설정의 폴더는 그 뒤 바뀔 수 있다)
        priorities: [...(u?.priorities ?? [])],
        stages: a.stages.map((x, i) => ({ ...x, skills: [...x.skills], md: mds[i] ?? "" })),
        tmp: null,
        at: 0,
        over: false,
        codex: null,
        thread: null,
        turn: null,
        ctx: { skillFiles: new Map(), called: new Set(), workDir: attachments?.workDir ?? a.workDir },
        files: new Map(),
        versions: new Map(),
        last: "",
      };
      pendingFiles.delete(slot);
      jobs.set(slot, job);
      if (mds.includes(null)) return finish(job, "fail", "틀을 찾을 수 없어요");
      void stage(job);
    },
    answered(slot, yes) {
      if (yes) jobs.get(slot)?.resume?.();
    },
    // 도는 턴이 있으면 멈추라고만 보내고 답은 기다리지 않는다
    stop(slot) {
      const job = jobs.get(slot);
      if (!job) return;
      interrupt(job);
      finish(job, "halt");
    },
    // core를 끝낼 때: 닫은 뒤 아직 끝나지 않은 것까지 모든 프로세스를 바로 죽인다
    stopAll() {
      for (const files of pendingFiles.values()) files.remove();
      pendingFiles.clear();
      for (const c of live) c.kill();
      for (const job of [...jobs.values()]) finish(job, "halt");
    },
  };
}
