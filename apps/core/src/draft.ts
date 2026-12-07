import { KEYWORD_MAX, NAME_MAX, type FrameLike, type UsageDraft, type WorkSize } from "@cubespace/protocol";

// 화면의 글자 한도(apps/client/src/renderer/model/draft.ts LIMITS)와 같다
const PRIORITY_MAX = 16;
const TASK_MAX = 60;

export type DraftSkill = { id: string; name: string; desc: string };
export type DraftAsk = { system: string; user: string; schema: Record<string, unknown> };

// 그 크기의 고를 수 있는 틀(숨긴 틀은 새 초안에 쓰지 않는다)
const framesOf = (frames: FrameLike[], size: WorkSize) => frames.filter((f) => f.size === size && !f.hidden);

// 구조화 출력은 글자 수 · 개수 제한을 받지 않아 스키마에 쓰지 않고 draftFrom이 자른다
const schemaOf = (frames: FrameLike[], size: WorkSize): Record<string, unknown> => ({
  type: "object",
  properties: {
    name: { type: "string" },
    frame: { type: "string", enum: framesOf(frames, size).map((f) => f.id) },
    priorities: { type: "array", items: { type: "string" } },
    stages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          tasks: { type: "array", items: { type: "string" } },
          skills: { type: "array", items: { type: "string" } },
        },
        required: ["tasks", "skills"],
        additionalProperties: false,
      },
    },
  },
  required: ["name", "frame", "priorities", "stages"],
  additionalProperties: false,
});

const frameLines = (frames: FrameLike[], size: WorkSize) =>
  framesOf(frames, size).map((f) => {
    const stages = f.stages
      .map(({ title, access }, i) => `${i + 1}. ${title}(${access === "read" ? "읽기" : "쓰기"})`)
      .join(" → ");
    return `- frame "${f.id}" (${f.name}): ${stages}`;
  });

export function draftAsk(frames: FrameLike[], purpose: string, size: WorkSize, skills: DraftSkill[]): DraftAsk {
  const small = size === "small";
  const system = [
    "너는 사용자가 적은 용도에 맞는 프리셋 초안을 한국어로 만든다.",
    "프리셋은 틀(frame)을 하나 고르고, 그 틀의 과정마다 AI가 할 일을 적은 것이다.",
    "",
    "쓸 수 있는 틀과 과정(차례대로, 읽기/쓰기):",
    ...frameLines(frames, size),
    "",
    "규칙:",
    "- stages는 고른 틀의 과정 수와 같은 개수로, 위 차례대로 하나씩 채운다.",
    "- 할 일은 그 과정의 권한 안에서만 적는다. 읽기 과정에는 파일을 고치거나 만드는 할 일을 넣지 않고, 살펴보기 · 정리 · 계획만 적는다. 쓰기 과정에서만 파일을 고치거나 만든다.",
    "- 모든 과정에 할 일을 하나 이상 적는다.",
    `- 글자 한도: 이름 ${NAME_MAX}자, 우선순위 ${PRIORITY_MAX}자, 할 일 ${small ? KEYWORD_MAX : TASK_MAX}자${small ? "(작은 작업의 할 일은 키워드로 짧게)" : ""}. 한도를 넘기지 않는다.`,
    "- 우선순위(priorities)는 이 용도에서 지킬 것을 짧은 말로 적는다.",
    "- 스킬(skills)은 사용자 글에 있는 목록의 id만 쓴다. 맞는 것이 없으면 빈 배열로 둔다.",
    "- 답은 주어진 스키마대로만 한다.",
  ].join("\n");
  const list = skills.length ? skills.map((s) => `${s.id} · ${s.name} · ${s.desc}`).join("\n") : "(없음)";
  const user = `용도:\n${purpose}\n\n스킬 목록(id · name · desc):\n${list}`;
  return { system, user, schema: schemaOf(frames, size) };
}

const texts = (v: unknown, max: number): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim().slice(0, max).trim())
        .filter(Boolean)
    : [];

// 모델이 준 값(파싱된 JSON)을 저장할 수 있는 초안으로. 못 쓰면 null
export function draftFrom(
  frames: FrameLike[],
  raw: unknown,
  purpose: string,
  size: WorkSize,
  skills: DraftSkill[],
): UsageDraft | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const frame = framesOf(frames, size).find((f) => f.id === r.frame);
  if (!frame) return null;
  const spec = frame.stages;
  if (!Array.isArray(r.stages) || r.stages.length !== spec.length) return null;
  const ids = new Set(skills.map((s) => s.id));
  const taskMax = frame.size === "small" ? KEYWORD_MAX : TASK_MAX;
  const stages: UsageDraft["stages"] = [];
  for (let i = 0; i < spec.length; i++) {
    const s = r.stages[i];
    if (!s || typeof s !== "object") return null;
    const x = s as Record<string, unknown>;
    const tasks = texts(x.tasks, taskMax);
    if (!tasks.length) return null;
    const picked = Array.isArray(x.skills)
      ? x.skills.filter((k): k is string => typeof k === "string" && ids.has(k))
      : [];
    const { key, title, access } = spec[i]!;
    stages.push({ key, title, access, tasks, skills: [...new Set(picked)] });
  }
  const name = typeof r.name === "string" ? r.name.trim().slice(0, NAME_MAX).trim() : "";
  return {
    name: name || purpose.trim().slice(0, 18),
    purpose,
    frame: frame.id,
    priorities: texts(r.priorities, PRIORITY_MAX),
    flags: [],
    stages,
  };
}
