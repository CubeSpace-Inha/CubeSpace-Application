import type { UsageDraft, WorkSize } from "./api";
import type { DraftModel } from "./cloud";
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

// 서버가 받는 모델 목록의 한도. core는 보내기 전에 cleanDraftModels로, 서버는 checkDraftModels로 같은 규칙을 쓴다
export const DRAFT_MODEL_COUNT = 30;
export const DRAFT_EFFORT_COUNT = 10;
export const DRAFT_EFFORTS: readonly string[] = ["low", "medium", "high", "xhigh", "max"];
// 모델 id · 세기 이름: 공백 없는 한 낱말, 80자까지
export const draftWord = (v: unknown): v is string =>
  typeof v === "string" && !!v.trim() && v.length <= 80 && !/\s/.test(v);

// 서버: 한도를 넘거나 모양이 틀리면 null(요청 전체를 거절한다)
export function checkDraftModels(v: unknown): DraftModel[] | null {
  if (!Array.isArray(v) || v.length > DRAFT_MODEL_COUNT) return null;
  const out: DraftModel[] = [];
  for (const m of v) {
    if (!m || typeof m !== "object") return null;
    const { model, efforts } = m as Record<string, unknown>;
    if (
      !draftWord(model) ||
      !Array.isArray(efforts) ||
      efforts.length > DRAFT_EFFORT_COUNT ||
      !efforts.every(draftWord)
    )
      return null;
    out.push({ model, efforts: efforts as string[] });
  }
  return out;
}

// core: Codex 목록에서 서버 한도 안에 드는 것만 남긴다. 거절당하지 않게 버리고 자른다
export function cleanDraftModels(models: readonly DraftModel[]): DraftModel[] {
  const out: DraftModel[] = [];
  for (const { model, efforts } of models) {
    if (out.length >= DRAFT_MODEL_COUNT) break;
    if (!draftWord(model) || out.some((x) => x.model === model)) continue;
    out.push({
      model,
      efforts: [...new Set(efforts.filter((e) => draftWord(e) && DRAFT_EFFORTS.includes(e)))].slice(
        0,
        DRAFT_EFFORT_COUNT,
      ),
    });
  }
  return out;
}

const runWord = (v: unknown): string | undefined => (draftWord(v) ? v : undefined);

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
