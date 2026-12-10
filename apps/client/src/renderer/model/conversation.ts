import {
  aiRunScope,
  type AiConversation,
  type AiConversationItem,
  type AiFileChange,
  type AiFlow,
  type AiHistoryItem,
  type AiHistoryRecord,
  type AiQuestion,
  type AiRun,
} from "@cubespace/protocol";

// 대화 화면의 한 차례(요청 · 과정 · 답). 기록의 작업과 지금 도는 작업을 같은 모양으로 맞춘다
export type Turn = {
  id: string;
  task: string;
  meta: { preset: string; range?: string; at: number; cube: string };
  workDir?: string;
  stages: AiHistoryRecord["stages"];
  flow: AiFlow[]; // 답으로 뺀 줄을 제외한 과정. 일하는 중이면 전부
  answer?: string;
  files: AiFileChange[];
  questions: AiQuestion[];
  attachments: string[];
  elapsedMs?: number; // 끝난 작업만(기록의 ended - started)
  phase: AiHistoryItem["phase"];
  error?: string;
  unsaved?: true;
};

const working = (phase: Turn["phase"]) => phase === "run" || phase === "ask";

// 답 = 작업이 멈춘 단계(at)의 저장된 결과 · 중간 응답(과정 글은 화면용으로 잘려 있다). 끝난 작업만 답이 있다.
// 기록의 과정은 여러 단계에 걸쳐 쌓이므로 앞 단계의 끝 줄을 답으로 올리지 않는다.
// 지금 작업의 과정은 지금 단계 줄만 있어 저장된 결과가 아직 없으면 과정에서 찾는다(live)
function split(
  flow: AiFlow[],
  stages: Turn["stages"],
  phase: Turn["phase"],
  at: number,
  live: boolean,
): { flow: AiFlow[]; answer?: string; skip?: number } {
  if (working(phase)) return { flow };
  const last = flow.findLast((f) => f.kind === "end" || f.kind === "say");
  const stored = stages[at] && (stages[at].result ?? stages[at].partial);
  if (stored !== undefined) {
    // 그 답을 보인 과정 줄(잘렸을 수 있다)은 과정 목록에서 뺀다
    const row = last && (last.kind === "end" || last.kind === "say") && stored.startsWith(last.text) ? last : null;
    return { flow: flow.filter((f) => f !== row), answer: stored, skip: at };
  }
  if (!live || !last || (last.kind !== "end" && last.kind !== "say")) return { flow };
  return { flow: flow.filter((f) => f !== last), answer: last.text };
}

function fromRecord(r: AiHistoryRecord): Turn {
  // 과정 기록(flow)이 없는 옛 기록은 단계 결과 · 중간 응답을 과정 줄로 바꿔 같은 자리에 보인다
  const old = !r.flow;
  const { flow, answer, skip } = split(r.flow ?? [], r.stages, r.phase, r.at, false);
  const rows: AiFlow[] = old
    ? r.stages.flatMap((s, i): AiFlow[] =>
        i === skip || (s.result ?? s.partial) === undefined
          ? []
          : s.result !== undefined
            ? [{ id: `${r.id}:${i}`, kind: "prev", text: s.title, result: s.result }]
            : [{ id: `${r.id}:${i}`, kind: "say", text: s.partial! }],
      )
    : flow;
  return {
    id: r.id,
    task: r.task,
    meta: { preset: r.name, ...(r.range && { range: r.range }), at: r.started, cube: r.cube },
    ...(r.workDir && { workDir: r.workDir }),
    stages: r.stages,
    flow: rows,
    ...(answer !== undefined && { answer }),
    files: r.files ?? [],
    questions: r.questions,
    attachments: r.attachmentNames,
    ...(r.ended !== undefined && { elapsedMs: Math.max(0, r.ended - r.started) }),
    phase: r.phase,
    ...(r.error && { error: r.error }),
    ...(r.unsaved && { unsaved: true as const }),
  };
}

// 기록의 작업들 + 지금 작업. 같은 id면 지금 작업이 이긴다(기록은 늦게 저장되므로 화면은 스냅샷을 믿는다)
export function turns(conv: AiConversation | null, ai: AiRun | undefined, cube = ""): Turn[] {
  const list = (conv?.runs ?? []).map(fromRecord);
  if (!ai) return list;
  const old = list.find((t) => t.id === ai.id);
  const { flow, answer } = split(ai.flow, old?.stages ?? [], ai.phase, ai.at, true);
  const now: Turn = {
    id: ai.id ?? "now",
    task: ai.task,
    meta: {
      preset: ai.name,
      range: aiRunScope(ai), // 기록이 오기 전에도 작업에 담긴 과정으로 안다
      at: old?.meta.at ?? Date.now(),
      cube: old?.meta.cube ?? cube,
    },
    workDir: ai.workDir,
    stages: old?.stages ?? ai.stages.map(({ title, tasks }) => ({ title, ...(tasks && { tasks }) })),
    flow,
    ...(answer !== undefined && { answer }),
    files: ai.files ?? [],
    questions: ai.questions ?? old?.questions ?? [],
    attachments: ai.attachmentNames ?? [],
    ...(old?.elapsedMs !== undefined && !working(ai.phase) && { elapsedMs: old.elapsedMs }),
    phase: ai.phase,
    ...(ai.error && { error: ai.error }),
    ...(old?.unsaved && { unsaved: true as const }),
  };
  return old ? list.map((t) => (t === old ? now : t)) : [...list, now];
}

// 과정 접기에 적는 개수: 결과 없는 앞 과정 표시줄은 세지 않는다
export const processCount = (turn: Turn): number =>
  turn.flow.filter((f) => f.kind !== "prev" || f.result !== undefined).length;

// 걸린 시간: 60초 미만은 "48초", 그 이상은 "2분 14초"
export function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ""}`;
}

const DAY = 86_400_000;
const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);
const dayDiff = (at: number, now: number) => Math.round((startOfDay(now) - startOfDay(at)) / DAY);
const clock = (at: number) => new Date(at).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });

// 차례 메타의 시각: 오늘은 시각만, 그 전은 날짜를 앞에 붙인다
export function stamp(at: number, now = Date.now()): string {
  if (dayDiff(at, now) === 0) return clock(at);
  return `${new Date(at).toLocaleDateString("ko-KR", { month: "long", day: "numeric" })} ${clock(at)}`;
}

// 목록 항목의 시각: 오늘은 시각, 그 전은 며칠 전
export function listStamp(at: number, now = Date.now()): string {
  const d = dayDiff(at, now);
  if (d <= 0) return clock(at);
  if (d < 7) return d === 1 ? "어제" : `${d}일 전`;
  return new Date(at).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
}

export const GROUPS = ["오늘", "어제", "이번 주", "그 전"] as const;
const groupOf = (at: number, now: number): (typeof GROUPS)[number] => {
  const d = dayDiff(at, now);
  return d <= 0 ? "오늘" : d === 1 ? "어제" : d < 7 ? "이번 주" : "그 전";
};

// 최근 것이 위인 목록을 오늘 · 어제 · 이번 주 · 그 전으로 묶는다. 빈 묶음은 뺀다
export function groupConversations(items: AiConversationItem[], now = Date.now()) {
  const out = new Map<string, AiConversationItem[]>();
  for (const item of items) {
    const g = groupOf(item.updated, now);
    out.set(g, [...(out.get(g) ?? []), item]);
  }
  return GROUPS.filter((g) => out.has(g)).map((g) => ({ name: g, items: out.get(g)! }));
}

const ago = (at: number, now: number) => {
  const m = Math.floor((now - at) / 60_000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  if (m < 1440) return `${Math.floor(m / 60)}시간 전`;
  return `${Math.floor(m / 1440)}일 전`;
};

// 지난 대화를 열었는데 큐브 · 프리셋 · 작업 폴더가 지금과 다르면 머리 아래에 띄울 한 줄. 같으면 null
export function staleNote(
  last: Turn,
  next: { cube: string; preset: string; scope: string; workDir: string },
  now = Date.now(),
): string | null {
  const same =
    last.meta.cube === next.cube &&
    last.meta.preset === next.preset &&
    (!last.workDir || last.workDir === next.workDir);
  if (same) return null;
  const preset = [next.preset, next.scope].filter(Boolean).join(" · ");
  return `${ago(last.meta.at, now)} 대화예요. 이어서 시키면 큐브 ${next.cube}의 지금 프리셋(${preset})으로 돌아요.`;
}
