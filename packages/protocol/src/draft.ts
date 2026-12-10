import type { UsageDraft, WorkSize } from "./api";
import type { FrameLike } from "./library";
import { stageRunSettings } from "./presetSettings";
import { KEYWORD_MAX, NAME_MAX } from "./usage";

// 화면의 글자 한도(apps/client/src/renderer/model/draft.ts LIMITS)와 같다
export const PRIORITY_MAX = 16;
export const TASK_MAX = 60;
// 개수 한도. 모델 답이 부풀어도 저장할 초안은 이 안에 든다
export const PRIORITY_COUNT = 6;
export const TASK_COUNT = 8;
export const SKILL_COUNT = 5;

// 글자 수를 먼저 자르고 빈 것을 거른 뒤 앞에서 count개만 남긴다
const texts = (v: unknown, max: number, count: number): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim().slice(0, max).trim())
        .filter(Boolean)
        .slice(0, count)
    : [];

const runWord = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() && !/\s/.test(v) ? v : undefined;

// 모델(서버)이 준 값(파싱된 JSON)을 저장할 수 있는 초안으로. 못 쓰면 null
export function draftFrom(
  frames: FrameLike[],
  raw: unknown,
  purpose: string,
  size: WorkSize,
  skills: Set<string>,
  customStages = false,
): UsageDraft | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  // 숨긴 틀과 다른 크기의 틀은 새 초안에 쓰지 않는다
  const frame = frames.find((f) => f.id === r.frame && f.size === size && !f.hidden);
  if (!frame) return null;
  const spec = frame.stages;
  if (!Array.isArray(r.stages) || !r.stages.length || (!customStages && r.stages.length !== spec.length)) return null;
  const used = new Set<string>();
  const taskMax = !customStages && frame.size === "small" ? KEYWORD_MAX : TASK_MAX;
  const stages: UsageDraft["stages"] = [];
  for (let i = 0; i < r.stages.length; i++) {
    const s = r.stages[i];
    if (!s || typeof s !== "object") return null;
    const x = s as Record<string, unknown>;
    const tasks = texts(x.tasks, taskMax, TASK_COUNT);
    if (!tasks.length) return null;
    const picked = Array.isArray(x.skills)
      ? x.skills.filter((k): k is string => typeof k === "string" && skills.has(k))
      : [];
    let stage = spec[i];
    if (customStages && (x.title !== undefined || x.access !== undefined || r.stages.length !== spec.length)) {
      if (typeof x.title !== "string" || !x.title.trim() || (x.access !== "read" && x.access !== "write")) return null;
      const title = x.title.trim();
      const template = spec.find((st) => st.title === title && !used.has(st.key));
      let key = template?.key ?? `stage-${i + 1}`;
      while (used.has(key) || (!template && spec.some((st) => st.key === key))) key += "-new";
      stage = { key, title, access: x.access };
    }
    if (!stage || used.has(stage.key)) return null;
    const { key, title, access } = stage;
    used.add(key);
    // 옛 서버는 model · effort를 주지 않는다. 목록과의 대조는 부르는 쪽(core)이 한다
    stages.push({
      key,
      title,
      access,
      tasks,
      skills: [...new Set(picked)].slice(0, SKILL_COUNT),
      ...stageRunSettings({ model: runWord(x.model), effort: runWord(x.effort) }),
    });
  }
  const name = typeof r.name === "string" ? r.name.trim().slice(0, NAME_MAX).trim() : "";
  return {
    name: name || purpose.trim().slice(0, 18).trim(),
    purpose,
    frame: frame.id,
    priorities: texts(r.priorities, PRIORITY_MAX, PRIORITY_COUNT),
    flags: [],
    stages,
  };
}
