import { checkAiAttachments, type AiAttachment } from "./aiAttachment";
import type { AiFlow, AiPhase, AiRun, Cube, Slot, Snapshot } from "./snapshot";

export type AiQuestion = {
  id: string;
  stage: string;
  question: string;
  attachmentNames?: string[];
  answer?: string;
  error?: string;
};
export type AiHistoryItem = {
  id: string;
  slot: Slot;
  cube: string;
  mac4: string;
  started: number;
  name: string;
  task: string;
  at: number;
  phase: AiPhase | "interrupted";
};
export const AI_HISTORY_PAGE_SIZE = 20;
export type AiFileChange = { path: string; kind: "add" | "update" | "delete" | null };
// AI가 작업 폴더에 쓴 파일 가운데 OS 기본 앱으로 열어도 되는 형식. 열기만 해서는 코드가 돌지 않는 글 · 문서 · 자료 · 그림 · 소스만 둔다.
// 거절 목록은 끝이 없고(.js · .py · .html · .svg · 바로가기 등 OS마다 다르다) AI가 쓴 파일에는 인터넷 표시(MOTW)도 없어서다
export const AI_FILE_OPEN_EXT: readonly string[] = [
  ".md",
  ".markdown",
  ".txt",
  ".log",
  ".csv",
  ".tsv",
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".css",
  ".scss",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".c",
  ".h",
  ".cc",
  ".cpp",
  ".hpp",
  ".cs",
  ".java",
  ".kt",
  ".go",
  ".rs",
  ".swift",
  ".graphql",
  ".proto",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".bmp",
  ".ico",
  ".pdf",
  ".docx",
  ".xlsx",
  ".pptx",
];
// 어느 OS에서든 같게 본다. Windows는 이름 끝 점 · 공백을 지우고 `a.cmd::$DATA`(대체 스트림)도 받아
// `evil.cmd.`가 evil.cmd로 실행되므로, 끝 점 · 공백을 떼고 보고 `:`가 든 이름은 통째로 거절한다
const aiFileExt = (path: string) => {
  const name = path
    .split(/[\\/]/)
    .pop()!
    .toLowerCase()
    .replace(/[. ]+$/, "");
  const dot = name.lastIndexOf(".");
  return !name.includes(":") && dot > 0 ? name.slice(dot) : null;
};
export const aiFileOpenable = (path: string) => AI_FILE_OPEN_EXT.includes(aiFileExt(path)!);
// 열지 않고 파일 탐색기에서 골라 보이기만 하는 형식. Office는 매크로 · 외부 연결을, PDF는 스크립트를 품을 수 있는데
// AI가 쓴 파일에는 인터넷 표시가 없어 제한된 보기가 걸리지 않는다. .rb · .php · .sql · .xml은 인터프리터나
// 브라우저가 맡아 실행할 수 있어 아예 목록에서 뺐다
export const AI_FILE_REVEAL_EXT: readonly string[] = [".docx", ".xlsx", ".pptx", ".pdf"];
export const aiFileRevealed = (path: string) => AI_FILE_REVEAL_EXT.includes(aiFileExt(path)!);
export type AiHistoryRecord = AiHistoryItem & {
  conversation: string; // 대화 번호(첫 작업 id). 옛 기록은 읽을 때 자기 id로 채운다
  workDir?: string;
  range?: string; // 시킬 때의 범위 이름
  stages: { title: string; tasks?: string[]; result?: string; partial?: string }[];
  attachmentNames: string[];
  questions: AiQuestion[];
  error?: string;
  unsaved?: true;
  flow?: AiFlow[]; // 단계 전환 때 화면에서 접힌 줄까지 쌓은 과정
  files?: AiFileChange[];
  suggestions?: string[];
  ended?: number; // 처음 일이 끝난(done · halt · fail · 중단) 때. 한 번 정하면 바꾸지 않는다
};
export type AiConversationItem = {
  id: string;
  title: string;
  cube: string;
  mac4: string;
  updated: number;
  phase: AiHistoryItem["phase"];
  runs: number;
};
export type AiConversationPage = { items: AiConversationItem[]; more: boolean };
export type AiConversation = { id: string; runs: AiHistoryRecord[] };

const FLOW_KEEP = 1_000;
const SEARCH_MAX = 8_000;
const CONTEXT_MAX = 12_000;
const CONTEXT_PART = 4_000;
const CONTEXT_RECENT = 3;
const firstLine = (text: string) => text.split("\n", 1)[0]!;

const working = (phase: AiHistoryItem["phase"]) => phase === "run" || phase === "ask";

// 작업에 담긴 과정으로 만든 범위 글(settingLabel과 같은 모양: "전체 과정" · "기획만"). 기록 메타와 AI 창 머리가 같이 쓴다
export const aiRunScope = (a: Pick<AiRun, "stage" | "stages">): string =>
  a.stage === "all" ? (a.stages.length === 1 ? a.stages[0]!.title : "전체 과정") : `${a.stages[0]?.title ?? a.stage}만`;
const historyItem = ({ id, slot, cube, mac4, started, name, task, at, phase }: AiHistoryRecord): AiHistoryItem => ({
  id,
  slot,
  cube,
  mac4,
  started,
  name,
  task: task.slice(0, 120),
  at,
  phase,
});

// 실행기가 단계 전환 때 접거나 상한으로 버린 줄도 남도록 prev가 아닌 줄을 id로 합친다
function gather(kept: AiFlow[] = [], rows: AiFlow[]) {
  const flow = [...kept];
  const at = new Map(flow.map((row, i) => [row.id, i]));
  let changed = false;
  for (const row of rows) {
    if (row.kind === "prev") continue;
    const i = at.get(row.id);
    if (i !== undefined && JSON.stringify(flow[i]) === JSON.stringify(row)) continue;
    if (i === undefined) at.set(row.id, flow.push(structuredClone(row)) - 1);
    else flow[i] = structuredClone(row);
    changed = true;
  }
  return { flow: flow.slice(-FLOW_KEEP), changed };
}

// 지금 작업(AiRun)이나 지난 대화의 작업 기록 어느 쪽이든 받는다
export function makeAiQuestion(
  ai: { id?: string; at: number; stages: { title: string }[] } | undefined,
  runId: string,
  text: string,
  files: AiAttachment[] = [],
): AiQuestion {
  if (!ai || !ai.id || ai.id !== runId) throw new Error("질문할 작업이 바뀌었어요.");
  if (typeof text !== "string" || !text.trim()) throw new Error("질문을 적어 주세요.");
  checkAiAttachments(files);
  return {
    id: crypto.randomUUID(),
    stage: ai.stages[ai.at]!.title,
    question: text.trim(),
    ...(files.length && { attachmentNames: files.map((f) => f.name) }),
  };
}

export const AI_HISTORY_WRITE_DELAY = 2_000; // ms. 일하는 중 가벼운 변경의 디스크 쓰기 간격

// 기록 목록에는 요약만 두고 본문은 열 때 읽는다. 메모리 대역도 같은 상태 전이를 따른다.
export function createRunArchive(disk?: {
  read(id: string): AiHistoryRecord;
  write(record: AiHistoryRecord): void;
  remove(id: string): void;
}) {
  const index = new Map<string, AiHistoryItem>();
  // 대화 묶기와 검색용. 본문(flow 등)은 메모리에 올리지 않는다
  const facts = new Map<string, { conversation: string; title: string; text: string }>();
  const memory = new Map<string, AiHistoryRecord>();
  let active = new Set<string>();
  function track(record: AiHistoryRecord) {
    index.set(record.id, historyItem(record));
    const text = [record.task, ...record.stages.map((s) => s.result ?? "")].join("\n");
    facts.set(record.id, {
      conversation: record.conversation,
      title: firstLine(record.task).slice(0, 120),
      text: text.slice(0, SEARCH_MAX).toLowerCase(),
    });
  }
  const runsOf = (conversation: string) =>
    [...index.values()]
      .filter((item) => facts.get(item.id)!.conversation === conversation)
      .sort((a, b) => a.started - b.started);
  // 일하는 중 가벼운 변경은 기록 id별로 한 번만 예약해 묶어 쓴다(미루지 않는다)
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  function cancel(id: string) {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }
  function save(record: AiHistoryRecord, light = false) {
    if (light && disk) {
      memory.set(record.id, record);
      track(record);
      if (!timers.has(record.id))
        timers.set(
          record.id,
          setTimeout(() => {
            timers.delete(record.id);
            const latest = memory.get(record.id);
            try {
              if (latest) disk.write(latest);
            } catch {
              // 타이머에서 던져 core를 죽이지 않는다. 다음 변경이 다시 예약한다
            }
          }, AI_HISTORY_WRITE_DELAY),
        );
      return;
    }
    cancel(record.id);
    if (disk) disk.write(record);
    if (!disk || working(record.phase) || record.questions.some((q) => !q.answer && !q.error))
      memory.set(record.id, record);
    else memory.delete(record.id);
    track(record);
  }
  function get(id: string) {
    if (!index.has(id)) throw new Error("작업 기록을 찾을 수 없어요.");
    const cached = memory.get(id);
    return cached ? structuredClone(cached) : disk!.read(id);
  }
  function capture(c: Cube, ai: AiRun, id: string) {
    const old = index.get(id);
    if (old?.phase === ai.phase && !working(ai.phase)) return;
    const latest = ai.flow.findLast((row) => row.kind === "say" || row.kind === "end");
    const stage = memory.get(id)?.stages[ai.at];
    const newText = latest?.text && stage?.result === undefined && latest.text !== stage?.partial;
    const moved =
      gather(memory.get(id)?.flow, ai.flow).changed ||
      JSON.stringify(ai.files) !== JSON.stringify(memory.get(id)?.files);
    if (old?.phase === ai.phase && old.at === ai.at && !newText && !moved) return;
    const record: AiHistoryRecord = old
      ? get(id)
      : {
          id,
          conversation: ai.conversation ?? id,
          workDir: ai.workDir,
          range: aiRunScope(ai),
          started: Date.now(),
          slot: c.slot,
          mac4: c.mac4,
          cube: c.name,
          name: ai.name,
          task: ai.task,
          stages: ai.stages.map(({ title, tasks }) => ({ title, ...(tasks && { tasks: [...tasks] }) })),
          attachmentNames: ai.attachmentNames ?? [],
          at: ai.at,
          phase: ai.phase,
          questions: [],
        };
    record.phase = ai.phase;
    if (!working(ai.phase) && record.ended === undefined) record.ended = Date.now();
    record.at = ai.at;
    const current = record.stages[ai.at];
    if (current && current.result === undefined && latest?.text) {
      if (ai.phase === "done" && latest.kind === "end") {
        current.result = latest.text;
        delete current.partial;
      } else current.partial = latest.text;
    }
    record.flow = gather(record.flow, ai.flow).flow;
    if (ai.files) record.files = structuredClone(ai.files);
    if (ai.error) record.error = ai.error;
    save(record, !!old && old.phase === ai.phase && old.at === ai.at && working(ai.phase));
  }
  return {
    get,
    // 남은 예약을 모두 바로 쓰고 지운다(core 종료 때)
    flush() {
      for (const id of [...timers.keys()]) {
        cancel(id);
        const latest = memory.get(id);
        if (latest) disk?.write(latest);
      }
    },
    restore(record: AiHistoryRecord) {
      let changed = false;
      if (working(record.phase)) {
        record.phase = "interrupted";
        changed = true;
      }
      for (const q of record.questions)
        if (!q.answer && !q.error) {
          q.error = "앱이 종료되어 답변이 중단됐어요.";
          changed = true;
        }
      if (changed || !disk) save(record);
      else track(record);
    },
    observe(snapshot: Snapshot) {
      const next = new Set<string>();
      for (const c of snapshot.cubes)
        if (c.ai?.id) {
          capture(c, c.ai, c.ai.id);
          if (working(c.ai.phase)) next.add(c.ai.id);
        }
      for (const id of active)
        if (!next.has(id) && working(index.get(id)!.phase)) {
          const record = get(id);
          record.phase = "interrupted";
          record.ended ??= Date.now();
          save(record);
        }
      active = next;
    },
    stageResult(id: string, at: number, result: string) {
      const record = get(id);
      record.stages[at]!.result = result;
      delete record.stages[at]!.partial;
      save(record);
    },
    question(id: string, q: AiQuestion) {
      const record = get(id);
      const i = record.questions.findIndex((entry) => entry.id === q.id);
      if (i === -1) record.questions.push(q);
      else record.questions[i] = q;
      save(record);
    },
    suggest(runId: string, list: string[]) {
      const record = get(runId);
      record.suggestions = [...list];
      save(record);
    },
    conversations(query?: string, page = 0): AiConversationPage {
      if (!Number.isSafeInteger(page) || page < 0) throw new Error("기록 페이지를 확인해 주세요.");
      const q = query?.trim().toLowerCase();
      const groups = new Map<string, AiHistoryItem[]>();
      for (const item of [...index.values()].sort((a, b) => a.started - b.started)) {
        const id = facts.get(item.id)!.conversation;
        const runs = groups.get(id);
        if (runs) runs.push(item);
        else groups.set(id, [item]);
      }
      const all = [...groups]
        .filter(([, runs]) => !q || runs.some((run) => facts.get(run.id)!.text.includes(q)))
        .map(([id, runs]): AiConversationItem => {
          const last = runs.at(-1)!;
          return {
            id,
            title: facts.get(runs[0]!.id)!.title,
            cube: last.cube,
            mac4: last.mac4,
            updated: last.started,
            phase: last.phase,
            runs: runs.length,
          };
        })
        .sort((a, b) => b.updated - a.updated);
      const offset = page * AI_HISTORY_PAGE_SIZE;
      return {
        items: all.slice(offset, offset + AI_HISTORY_PAGE_SIZE),
        more: all.length > offset + AI_HISTORY_PAGE_SIZE,
      };
    },
    conversation(id: string): AiConversation {
      const runs = runsOf(id);
      if (!runs.length) throw new Error("작업 기록을 찾을 수 없어요.");
      return { id, runs: runs.map((run) => get(run.id)) };
    },
    // 작업 하나씩 지우고 성공한 것만 목록에서 뺀다. 남은 것은 다시 지우면 이어서 지운다
    removeConversation(id: string) {
      const runs = runsOf(id);
      if (!runs.length) throw new Error("작업 기록을 찾을 수 없어요.");
      if (runs.some((run) => working(run.phase))) throw new Error("진행 중인 작업이 있는 대화는 지울 수 없어요");
      let failed = false;
      for (const run of runs) {
        cancel(run.id);
        try {
          disk?.remove(run.id);
        } catch {
          failed = true;
          continue;
        }
        index.delete(run.id);
        facts.delete(run.id);
        memory.delete(run.id);
        active.delete(run.id);
      }
      if (failed) throw new Error("일부 기록을 지우지 못했어요. 다시 지워 주세요");
    },
    // 최근 작업은 요청과 마지막 결과, 오래된 작업은 요청 첫 줄만 싣고 넘치면 오래된 것부터 뺀다
    contextFor(conversation: string) {
      const runs = runsOf(conversation);
      const parts = runs.map((item, i) => {
        const record = get(item.id);
        if (i < runs.length - CONTEXT_RECENT) return `요청: ${firstLine(record.task).slice(0, CONTEXT_PART)}`;
        const result = record.stages.findLast((s) => s.result !== undefined)?.result;
        return (
          `요청: ${record.task.slice(0, CONTEXT_PART)}` + (result ? `\n결과: ${result.slice(0, CONTEXT_PART)}` : "")
        );
      });
      const join = () => ["앞서 이 대화에서 한 일:", ...parts].join("\n\n");
      while (parts.length && join().length > CONTEXT_MAX) parts.shift();
      return parts.length ? join() : "";
    },
    latest(mac4: string) {
      let best: AiHistoryItem | undefined;
      for (const item of index.values()) if (item.mac4 === mac4 && (!best || item.started >= best.started)) best = item;
      return best ? facts.get(best.id)!.conversation : null;
    },
  };
}
export type RunArchive = ReturnType<typeof createRunArchive>;
