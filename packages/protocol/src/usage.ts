import { stageRunSettings, validPresetSettings } from "./presetSettings";
import type { UsageDraft } from "./api";
import type { CubeSetting, FrameId, Prefs, Skill, Snapshot, Usage, UsageStage } from "./snapshot";
import { stageAccess, stagesMatchFrame, type LibFrame, type FrameLike } from "./library";

// 용도(Usage)의 견본 · 단계 파일 본문. 틀은 library.ts.

export const NAME_MAX = 20; // 프리셋 이름 글자 수 한도(화면 · core 같이)

export const KEYWORD_MAX = 16; // 할 일 키워드 글자 수 한도

export const ACCESS_TEXT = { read: "읽기", write: "쓰기" } as const;

// 과정은 읽기 · 쓰기 모두 GPT(ChatGPT 계정 하나)가 맡는다
export const providerOf = (access: "read" | "write") => {
  void access;
  return "codex";
};

export type StageSource = {
  key: string;
  title: string;
  access: "read" | "write";
  role: string;
  tasks: string[];
  dont: string[];
  result: [heading: string, guide: string][];
};

// 단계 파일 본문(머리말 + 역할 · 할 일 · 하지 말 것 · 결과 형식)
export function stageMd(frame: FrameId, x: StageSource): string {
  return (
    `---\nid: ${frame}.${x.key}\nframe: ${frame}\nstage: ${x.key}\ntitle: ${x.title}\nprovider: ${providerOf(x.access)}\naccess: ${x.access}\n---\n\n## 역할\n${x.role}\n\n## 할 일\n` +
    x.tasks.map((t, i) => `${i + 1}. ${t}\n   - 쓸 것: 없음`).join("\n") +
    "\n\n## 하지 말 것\n" +
    x.dont.map((t) => `- ${t}`).join("\n") +
    "\n\n## 결과 형식\n" +
    x.result.map(([h, g]) => `### ${h}\n${g}`).join("\n") +
    "\n"
  );
}

// 전환 목록 한 줄의 범위 글: 과정 전체면 "전체 과정", 아니면 "기획만"처럼 과정 title + "만"(모르는 key는 key 그대로)
export const settingLabel = (u: Usage, stage: string) =>
  stage === "all"
    ? u.stages.length === 1
      ? u.stages[0]!.title
      : "전체 과정"
    : `${u.stages.find((s) => s.key === stage)?.title ?? stage}만`;

export function buildStages(draft: UsageDraft): UsageStage[] {
  return draft.stages.map((st) => ({
    key: st.key,
    title: st.title,
    access: st.access,
    tasks: st.tasks,
    skills: st.skills,
    ...stageRunSettings(st),
    provider: providerOf(st.access),
  }));
}

export function usageStageAccess(u: Usage, stage: UsageStage, frames: FrameLike[]) {
  return u.customStages ? stage.access : stageAccess(frames, u.frame, stage.key);
}

// 검토된 구조와 현재 라이브러리로만 본문을 만든다. 저장 파일의 임의 md는 실행하지 않는다.
export function reviewedRunMd(frame: LibFrame, stage: UsageStage) {
  // 단계는 key로 이어진다: 이름을 바꾸거나 서버가 과정 제목을 고쳐도 지시문은 따라간다.
  // 권한이 달라지면 틀의 하지 말 것 · 결과 형식이 맞지 않으므로 붙이지 않는다
  const template = frame.stages.find((s) => s.key === stage.key && s.access === stage.access);
  const header = `---
id: ${frame.id}.${stage.key}
frame: ${frame.id}
stage: ${stage.key}
title: ${stage.title}
provider: ${providerOf(stage.access)}
access: ${stage.access}
---`;
  const sections = [header];
  if (template) sections.push("## 역할\n" + template.role);
  sections.push("## 할 일\n" + stage.tasks.map((task, i) => `${i + 1}. ${task}`).join("\n"));
  if (stage.skills.length) sections.push("## 사용할 수 있는 스킬\n" + stage.skills.map((id) => "- " + id).join("\n"));
  if (template)
    sections.push(
      "## 하지 말 것\n" + template.dont.map((t) => "- " + t).join("\n"),
      "## 결과 형식\n" + template.result.map(([h, g]) => `### ${h}\n${g}`).join("\n"),
    );
  return sections.join("\n\n") + "\n";
}

export type PresetSample = {
  name: string;
  frame: FrameId;
  purpose: string;
  priorities: string[]; // 일하는 태도
  stages: { tasks: string[]; skills: string[] }[]; // 틀의 과정 순서
};

// 프리셋 견본 넷: 시안 app-screens.html의 SAMPLES. 스킬은 검증 목록에 있는 것만 단다
export const PRESET_SAMPLES: PresetSample[] = [
  {
    name: "웹 앱 개발",
    frame: "dev",
    purpose: "React와 TypeScript로 만드는 웹 앱 개발",
    priorities: ["타입 안전성", "작은 단위로", "기존 규칙 존중"],
    stages: [
      {
        tasks: [
          "요청을 사용자가 보는 동작 한 줄로 정리한다",
          "관련 컴포넌트와 타입 파일을 찾아 경로를 적는다",
          "린트와 테스트 관례를 읽고 근거 파일을 적는다",
        ],
        skills: [],
      },
      {
        tasks: [
          "컴포넌트 구조와 상태 흐름을 정한다",
          "외부 입력이 들어오는 타입 경계를 정한다",
          "새로 쓰는 라이브러리의 최신 사용법을 확인한다",
        ],
        skills: [],
      },
      {
        tasks: ["작은 단위로 나눠 하나씩 구현한다", "단위마다 테스트를 먼저 쓴다", "타입 검사와 린트를 통과시킨다"],
        skills: ["anthropics-skills-frontend-design"],
      },
      {
        tasks: ["바뀐 파일을 읽고 요청과 다른 곳을 찾는다", "기존 규칙을 어긴 곳을 찾는다", "빠진 테스트를 적는다"],
        skills: [],
      },
    ],
  },
  {
    name: "강의 슬라이드",
    frame: "lecture",
    purpose: "대학 강의에 쓸 슬라이드 자료 만들기",
    priorities: ["쉬운 말", "출처 표기", "한 장에 한 가지"],
    stages: [
      { tasks: ["강의 목표와 듣는 사람을 한 줄로 정한다", "한 차시를 장 단위 목차로 나눈다"], skills: [] },
      { tasks: ["목차마다 근거 자료를 찾아 출처와 함께 적는다", "자료끼리 서로 다른 내용을 표시한다"], skills: [] },
      {
        tasks: ["한 장에 한 가지 내용만 담아 슬라이드를 쓴다", "Markdown 원본을 함께 쓴다"],
        skills: ["anthropics-skills-theme-factory"],
      },
      { tasks: ["슬라이드와 원본의 내용이 같은지 본다", "출처 없는 주장을 찾는다"], skills: [] },
    ],
  },
  {
    name: "데이터 분석",
    frame: "dev",
    purpose: "Python으로 하는 데이터 분석",
    priorities: ["다시 돌려도 같게", "가정 밝히기", "작은 단위로"],
    stages: [
      {
        tasks: [
          "분석으로 답할 질문을 한 줄로 정한다",
          "데이터 파일과 열의 뜻을 확인한다",
          "결과물의 형태(표, 그래프, 보고서)를 정한다",
        ],
        skills: [],
      },
      { tasks: ["전처리 순서를 정한다", "확인할 가정을 적는다", "질문마다 맞는 그래프를 고른다"], skills: [] },
      {
        tasks: ["작은 단계로 나눠 하나씩 돌린다", "단계마다 중간 결과를 확인한다", "난수 시드를 고정한다"],
        skills: [],
      },
      {
        tasks: [
          "숫자와 그래프가 서로 맞는지 본다",
          "빠진 값을 어떻게 다뤘는지 확인한다",
          "결론이 데이터로 뒷받침되는지 본다",
        ],
        skills: [],
      },
    ],
  },
  {
    name: "오타 고치기",
    frame: "quick",
    purpose: "문서와 주석의 오타 고치기",
    priorities: ["뜻은 그대로", "바꾼 곳만 알리기"],
    stages: [{ tasks: ["오타 찾기", "문장 다듬기", "띄어쓰기 맞추기"], skills: [] }],
  },
];

// 설정 값의 처음 값(시안과 같다)
export function setSkillBlocked(s: Snapshot, id: string, blocked: boolean): void {
  if (!s.skills.some((skill) => skill.id === id) || typeof blocked !== "boolean")
    throw new Error("스킬을 확인해 주세요.");
  const ids = new Set(s.settings.prefs.blockedSkills);
  if (blocked) ids.add(id);
  else ids.delete(id);
  s.settings.prefs.blockedSkills = [...ids];
}

export const DEFAULT_PREFS: Prefs = {
  dropBind: true,
  askInstall: true,
  blockedSkills: [],
  webTools: false,
  autoStart: true,
  tray: true,
  usageLog: false,
  padLed: 25, // 패드 펌웨어 기본 밝기의 25%. 창 칸 3 · 테두리 4 · 적외선 9 (255 중)
  cubeLed: 38, // 단계 3(cubeBrightPct(3)). 단계 8이 큐브 원래 밝기
  workDir: "",
  gameLevel: 1,
  gameBest: {},
};

// 큐브의 전환 목록에서 keep이 거짓인 줄을 뺀다. 지금(current) 줄이 남으면 그 줄을 따라가고,
// 지금 줄이 빠지면 뒤에 있던 줄(없으면 마지막 줄)로 맞춘다. 빼기 · 프리셋 지우기 · 가짜 API가 함께 쓴다
export function filterSettings(c: { settings: CubeSetting[]; current: number }, keep: (x: CubeSetting) => boolean) {
  const kept = c.settings.filter(keep);
  const before = c.settings.slice(0, c.current).filter(keep).length;
  c.settings = kept;
  c.current = Math.min(before, Math.max(0, kept.length - 1));
}

// 없는 프리셋이나 없는 과정("all"이 아닌)을 가리키는 줄을 뺀다
export function pruneSettings(usages: Usage[], c: { settings: CubeSetting[]; current: number }) {
  filterSettings(c, (x) => {
    const u = usages.find((y) => y.id === x.usage);
    return !!u && (x.stage === "all" || u.stages.some((y) => y.key === x.stage));
  });
}

function stageListIssues(stages: unknown, skills?: Skill[]): string[] {
  if (!Array.isArray(stages) || stages.length === 0) return ["단계를 하나 이상 추가해 주세요."];
  const issues: string[] = [];
  const keys = new Set<string>();
  for (const [index, value] of stages.entries()) {
    const position = `${index + 1}번째 단계`;
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      issues.push(`${position}의 형식이 올바르지 않아요.`);
      continue;
    }
    const { key, title, access, tasks, skills: ids, model, effort } = value as Record<string, unknown>;
    const label = typeof title === "string" && title.trim() ? `${position} ‘${title}’` : position;
    if (
      typeof key !== "string" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(key) ||
      key === "all" ||
      Object.hasOwn(Object.prototype, key)
    ) {
      issues.push(`${label}의 단계 키를 사용할 수 없어요.`);
    } else if (keys.has(key)) {
      issues.push(`${label}의 단계 키가 다른 단계와 겹쳐요.`);
    } else keys.add(key);
    if (typeof title !== "string" || !title.trim()) issues.push(`${label}의 이름을 입력해 주세요.`);
    if (!validPresetSettings({ model, effort })) issues.push(`${label}의 모델 · 생각 세기를 확인해 주세요.`);
    if (access !== "read" && access !== "write") issues.push(`${label}의 권한을 선택해 주세요.`);
    if (!Array.isArray(tasks) || !tasks.length || tasks.some((t) => typeof t !== "string" || !t.trim()))
      issues.push(`${label}의 할 일에 빈 항목이 있어요. 수행할 내용을 적어 주세요.`);
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string" || !id.trim())) {
      issues.push(`${label}의 스킬 목록을 확인해 주세요.`);
    } else if (skills) {
      for (const id of ids) {
        const skill = skills.find((x) => x.id === id);
        if (!skill) issues.push(`${label}의 스킬 ‘${id}’을 찾을 수 없어요.`);
        else if (skill.state === "revoked") issues.push(`${label}의 스킬 ‘${skill.name}’은 철회됐어요.`);
        else if (access === "read" && skill.access === "write")
          issues.push(`${label}은 읽기 단계라 쓰기 스킬 ‘${skill.name}’을 사용할 수 없어요.`);
      }
    }
  }
  return issues;
}

export const validStageList = (stages: unknown): boolean => stageListIssues(stages).length === 0;

export function hasRunnableStages(frames: FrameLike[], u: Usage): boolean {
  if (!u.customStages) return stagesMatchFrame(frames, u);
  return frames.some((frame) => frame.id === u.frame) && validStageList(u.stages);
}

export function stageIssues(draft: UsageDraft, skills: Skill[]): string[] {
  if (!draft || typeof draft.frame !== "string" || !draft.frame.trim()) return ["작업 틀을 확인해 주세요."];
  if (!validPresetSettings(draft.runSettings)) return ["작업 설정을 확인해 주세요."];
  const issues = stageListIssues(draft.stages, skills);
  if (draft.runSettings?.readOnly && Array.isArray(draft.stages) && draft.stages.some((st) => st?.access === "write"))
    issues.push("읽기 전용 프리셋의 쓰기 단계를 읽기로 바꾸거나 파일 권한 설정을 바꿔 주세요.");
  return issues;
}
