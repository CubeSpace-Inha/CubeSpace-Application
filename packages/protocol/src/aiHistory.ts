import { checkAiAttachments, type AiAttachment } from "./aiAttachment";
import type { AiPhase, AiRun, Cube, Slot, Snapshot } from "./snapshot";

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
export type AiHistoryPage = { items: AiHistoryItem[]; more: boolean };
export type AiHistoryRecord = AiHistoryItem & {
  stages: { title: string; tasks?: string[]; result?: string; partial?: string }[];
  attachmentNames: string[];
  questions: AiQuestion[];
  error?: string;
  unsaved?: true;
};

const working = (phase: AiHistoryItem["phase"]) => phase === "run" || phase === "ask";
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

export function makeAiQuestion(
  ai: AiRun | undefined,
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

// 기록 목록에는 요약만 두고 본문은 열 때 읽는다. 메모리 대역도 같은 상태 전이를 따른다.
export function createRunArchive(disk?: { read(id: string): AiHistoryRecord; write(record: AiHistoryRecord): void }) {
  const index = new Map<string, AiHistoryItem>();
  const memory = new Map<string, AiHistoryRecord>();
  let active = new Set<string>();
  function save(record: AiHistoryRecord) {
    if (disk) disk.write(record);
    if (!disk || working(record.phase) || record.questions.some((q) => !q.answer && !q.error))
      memory.set(record.id, record);
    else memory.delete(record.id);
    index.set(record.id, historyItem(record));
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
    if (old?.phase === ai.phase && old.at === ai.at && !newText) return;
    const record: AiHistoryRecord = old
      ? get(id)
      : {
          id,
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
    record.at = ai.at;
    const current = record.stages[ai.at];
    if (current && current.result === undefined && latest?.text) {
      if (ai.phase === "done" && latest.kind === "end") {
        current.result = latest.text;
        delete current.partial;
      } else current.partial = latest.text;
    }
    if (ai.error) record.error = ai.error;
    save(record);
  }
  return {
    get,
    list(mac4?: string, page = 0): AiHistoryPage {
      if (!Number.isSafeInteger(page) || page < 0) throw new Error("기록 페이지를 확인해 주세요.");
      const offset = page * AI_HISTORY_PAGE_SIZE;
      const all = [...index.values()]
        .reverse()
        .filter((entry) => mac4 === undefined || entry.mac4 === mac4)
        .sort((a, b) => b.started - a.started);
      return {
        items: all.slice(offset, offset + AI_HISTORY_PAGE_SIZE),
        more: all.length > offset + AI_HISTORY_PAGE_SIZE,
      };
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
      else index.set(record.id, historyItem(record));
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
  };
}
export type RunArchive = ReturnType<typeof createRunArchive>;
