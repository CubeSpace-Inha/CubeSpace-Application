import { NAME_MAX, type Slot, type Usage, type UsageDraft } from "@cubespace/protocol";

export const LIMITS = { name: NAME_MAX, priority: 16, task: 60 };

// loads = 새 초안에서 저장 뒤 담을 큐브(고른 때의 큐브를 mac4로 기억한다)
export type Draft = UsageDraft & { editId?: string; loads: { slot: Slot; mac4: string; stage: string }[] };

export function toDraft(u: Usage): Draft {
  return {
    editId: u.id,
    name: u.name,
    purpose: u.purpose,
    frame: u.frame,
    priorities: [...u.priorities],
    flags: [...u.flags],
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

// 시안 send()의 초안 규칙: 글에 과정 이름이 있으면 그 과정의 할 일로, 없으면 일하는 태도로 넣는다
export function applyText(d: Draft, text: string): { draft: Draft; reply: string; stage: number | null } {
  const t = text.trim();
  if (!t) return { draft: d, reply: "", stage: null };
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

// 저장하러 보낼 모양: 화면에서만 쓰는 칸(editId, loads)을 뺀다
export function toUsageDraft(d: Draft): UsageDraft {
  const { editId, loads, ...rest } = d;
  void editId;
  void loads;
  return rest;
}

// 담을 범위 글. 저장한 프리셋은 settingLabel을 쓰지만 초안은 Usage가 아니라서 같은 글을 과정 목록에서 만든다
export const scopeText = (d: { stages: { key: string; title: string }[] }, stage: string): string =>
  stage === "all" ? "전체 과정" : `${d.stages.find((s) => s.key === stage)?.title ?? stage}만`;

// 새 프리셋을 시작할 때 대화의 첫 말
export const GREET =
  "어떤 일에 쓸 프리셋을 만들까요? 이번에 할 일 하나가 아니라, 같은 종류의 일에 계속 다시 쓸 용도를 적어 주세요.";
