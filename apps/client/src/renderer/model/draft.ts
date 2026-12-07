import {
  isSmall,
  KEYWORD_MAX,
  NAME_MAX,
  type FrameInfo,
  type SampleWhy,
  type Slot,
  type Usage,
  type UsageDraft,
} from "@cubespace/protocol";

export const LIMITS = { name: NAME_MAX, priority: 16, task: 60 };

// loads = 새 초안에서 저장 뒤 담을 큐브(고른 때의 큐브를 mac4로 기억한다)
// 견본 초안의 까닭 글. core는 까닭 이름만 주고 글은 화면이 붙인다
export const SAMPLE_WHY: Record<SampleWhy, string> = {
  off: "서버를 쓰지 않는 설정이에요",
  down: "서버에 연결할 수 없어요",
  limit: "요청이 많아요. 잠시 뒤 다시 만들어 보세요",
  bad: "서버가 준 초안을 쓸 수 없었어요",
};

export type Draft = UsageDraft & { editId?: string; loads: { slot: Slot; mac4: string; stage: string }[] };

export function toDraft(u: Usage): Draft {
  return {
    editId: u.id,
    name: u.name,
    purpose: u.purpose,
    frame: u.frame,
    priorities: [...u.priorities],
    flags: [...u.flags],
    ...(u.led ? { led: structuredClone(u.led) } : {}),
    ...(u.plan ? { plan: { ...u.plan } } : {}),
    stages: u.stages.map(({ key, title, access, tasks, skills }) => ({
      key,
      title,
      access,
      tasks: [...tasks],
      skills: [...skills],
    })),
    loads: [],
  };
}

export function addPriority(d: Draft, text: string): Draft {
  const t = text.trim().slice(0, LIMITS.priority);
  if (!t || d.priorities.includes(t)) return d;
  return { ...d, priorities: [...d.priorities, t] };
}

const withStage = (d: Draft, stage: number, fn: (tasks: string[]) => string[]): Draft => ({
  ...d,
  stages: d.stages.map((s, i) => (i === stage ? { ...s, tasks: fn(s.tasks) } : s)),
});

export function setTask(d: Draft, stage: number, index: number, text: string): Draft {
  const t = text.trim().slice(0, LIMITS.task);
  if (!t || d.stages[stage]?.tasks[index] === undefined) return d;
  return withStage(d, stage, (tasks) => tasks.map((x, i) => (i === index ? t : x)));
}

export function addTask(d: Draft, stage: number, text: string): Draft {
  const t = text.trim().slice(0, LIMITS.task);
  if (!t || !d.stages[stage]) return d;
  return withStage(d, stage, (tasks) => [...tasks, t]);
}

export function removeTask(d: Draft, stage: number, index: number): Draft {
  if (d.stages[stage]?.tasks[index] === undefined) return d;
  return withStage(d, stage, (tasks) => tasks.filter((_, i) => i !== index));
}

export function toggleSkill(d: Draft, stage: number, skill: string): Draft {
  if (!d.stages[stage]) return d;
  return {
    ...d,
    stages: d.stages.map((s, i) =>
      i === stage
        ? { ...s, skills: s.skills.includes(skill) ? s.skills.filter((x) => x !== skill) : [...s.skills, skill] }
        : s,
    ),
  };
}

// 작은 작업의 할 일 키워드 더하기: 한 과정뿐이고 글자 수 한도에서 자른다. 이미 있으면 그대로 둔다
export function addKeyword(d: Draft, text: string): Draft {
  const k = text.trim().slice(0, KEYWORD_MAX);
  if (!k || !d.stages[0] || d.stages[0].tasks.includes(k)) return d;
  return withStage(d, 0, (tasks) => [...tasks, k]);
}

// 초안을 다 만들기까지의 걸음 수: 용도 읽기와 과정마다 하나. 초안을 받는 중(draft가 없음)이거나 비어 있으면 5로 둔다
export const stepsOf = (d: Draft | null): number => (d ? d.stages.length + 1 : 5);

// 만드는 중인가(progress가 걸음 수에 못 미침)
export const isBuilding = (s: { draft: Draft | null; progress: number }): boolean => s.progress < stepsOf(s.draft);

// 시안 send()의 초안 규칙: 작은 작업이면 글을 키워드로 넣는다. 큰 작업이면 글에 과정 이름이 있을 때 그 과정의 할 일로, 없으면 일하는 태도로 넣는다
export function applyText(
  frames: FrameInfo[],
  d: Draft,
  text: string,
): { draft: Draft; reply: string; stage: number | null } {
  const t = text.trim();
  if (!t) return { draft: d, reply: "", stage: null };
  if (isSmall(frames, d.frame)) {
    return { draft: addKeyword(d, t), reply: "할 일 키워드로 넣었어요. 오른쪽에서 뺄 수 있어요.", stage: 0 };
  }
  const i = d.stages.findIndex((s) => t.includes(s.title));
  if (i >= 0) {
    return {
      draft: addTask(d, i, t),
      reply: `${d.stages[i]!.title} 과정에 한 줄로 넣었어요. 오른쪽에서 문장을 다듬거나 지울 수 있어요.`,
      stage: i,
    };
  }
  return {
    draft: addPriority(d, t),
    reply:
      "어느 과정인지 없어서 일하는 태도에 넣었어요. 기획, 검토처럼 과정 이름을 넣어 적으면 그 과정의 할 일이 돼요.",
    stage: null,
  };
}

// 저장하러 보낼 모양: 화면에서만 쓰는 칸(editId, loads)과 견본 표시(from, why)를 뺀다. plan은 남긴다
export function toUsageDraft(d: Draft): UsageDraft {
  const { editId, loads, from, why, ...rest } = d;
  void editId;
  void loads;
  void from;
  void why;
  return rest;
}

// 담을 범위 글. 저장한 프리셋은 settingLabel을 쓰지만 초안은 Usage가 아니라서 같은 글을 과정 목록에서 만든다
export const scopeText = (d: { stages: { key: string; title: string }[] }, stage: string): string =>
  stage === "all"
    ? d.stages.length === 1
      ? d.stages[0]!.title
      : "전체 과정"
    : `${d.stages.find((s) => s.key === stage)?.title ?? stage}만`;

// 새 프리셋을 시작할 때 대화의 첫 말
export const GREET =
  "어떤 일에 쓸 프리셋을 만들까요? 이번에 할 일 하나가 아니라, 같은 종류의 일에 계속 다시 쓸 용도를 적어 주세요.";
