import {
  TASK_MAX,
  NAME_MAX,
  stageRunSettings,
  type SampleWhy,
  type Slot,
  type Usage,
  type UsageDraft,
} from "@cubespace/protocol";

export const LIMITS = { name: NAME_MAX, priority: 16, task: TASK_MAX };

// loads = 새 초안에서 저장 뒤 담을 큐브(고른 때의 큐브를 mac4로 기억한다)
// 견본 초안의 까닭 글. core는 까닭 이름만 주고 글은 화면이 붙인다
export const SAMPLE_WHY: Record<SampleWhy, string> = {
  off: "서버를 쓰지 않는 설정이에요",
  down: "서버에 연결할 수 없어요",
  limit: "요청이 많아요. 잠시 뒤 다시 만들어 보세요",
  bad: "서버가 준 초안을 쓸 수 없었어요",
};

export type Draft = UsageDraft & {
  editId?: string;
  baseVersion?: number;
  loads: { slot: Slot; mac4: string; stage: string }[];
};

export function toDraft(u: Usage): Draft {
  return {
    ...(u.runSettings && { runSettings: { ...u.runSettings } }),
    editId: u.id,
    baseVersion: u.version,
    name: u.name,
    purpose: u.purpose,
    frame: u.frame,
    priorities: [...u.priorities],
    flags: [...u.flags],
    ...(u.led ? { led: structuredClone(u.led) } : {}),
    ...(u.plan ? { plan: { ...u.plan } } : {}),
    stages: u.stages.map((st) => ({
      key: st.key,
      title: st.title,
      access: st.access,
      tasks: [...st.tasks],
      skills: [...st.skills],
      ...stageRunSettings(st),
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

export function setTask(d: Draft, stage: number, index: number, text: string, typing = false): Draft {
  const t = (typing ? text : text.trim()).slice(0, LIMITS.task);
  if ((!typing && !t) || d.stages[stage]?.tasks[index] === undefined) return d;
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

// 초안을 다 만들기까지의 걸음 수: 용도 읽기와 과정마다 하나. 초안을 받는 중(draft가 없음)이거나 비어 있으면 5로 둔다
export const stepsOf = (d: Draft | null): number => (d ? d.stages.length + 1 : 5);

// 만드는 중인가(progress가 걸음 수에 못 미침)
export const isBuilding = (s: { draft: Draft | null; progress: number }): boolean => s.progress < stepsOf(s.draft);

// 개발용 미리보기에서만 쓰는 첨삭 대역. 대상이 모호하면 원본을 돌려준다.
export function applyText(d: Draft, text: string): { draft: Draft; reply: string; stage: number | null } {
  const t = text.trim();
  if (!t) return { draft: d, reply: "", stage: null };
  const i = d.stages.length === 1 ? 0 : d.stages.findIndex((s) => t.includes(s.title));
  if (i >= 0) {
    return {
      draft: addTask(d, i, t),
      reply: `${d.stages[i]!.title} 과정에 한 줄로 넣었어요. 오른쪽에서 문장을 다듬거나 지울 수 있어요.`,
      stage: i,
    };
  }
  return {
    draft: d,
    reply: "어느 단계를 바꿀까요? 단계 이름을 알려 주세요.",
    stage: null,
  };
}

// 저장하러 보낼 모양: 화면에서만 쓰는 칸(editId, loads)과 견본 표시(from, why)를 뺀다. plan은 남긴다
export function toUsageDraft(d: Draft): UsageDraft {
  const { editId, baseVersion, loads, from, why, ...rest } = d;
  void editId;
  void baseVersion;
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

export const withSkill = (d: Draft, key: string, id: string, on: boolean): Draft => {
  const index = d.stages.findIndex((s) => s.key === key);
  return index < 0 || d.stages[index]!.skills.includes(id) === on ? d : toggleSkill(d, index, id);
};
