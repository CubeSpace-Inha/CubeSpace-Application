// 빈 항목은 앱·큐브·Codex 기본값을 따른다. 폴더는 로컬 실행용이다.
export type PresetSettings = {
  workDir?: string;
  model?: string;
  effort?: string;
  stageMinutes?: number;
  readOnly?: boolean;
  webSearch?: boolean;
  autoSkills?: boolean;
};

// 단계마다 고른 모델 · 생각 세기. 없으면 프리셋 · 큐브 값을 따른다
export type StageRunSettings = Pick<PresetSettings, "model" | "effort">;
export const stageRunSettings = (x: StageRunSettings): StageRunSettings => ({
  ...(x.model !== undefined && { model: x.model }),
  ...(x.effort !== undefined && { effort: x.effort }),
});

export type AiRunOptions = Pick<PresetSettings, "model" | "effort"> & { progression?: "auto" | "review" };

export type AiModel = {
  model: string;
  name: string;
  isDefault: boolean;
  defaultEffort?: string;
  efforts: string[];
};

export function cubeModelEffort(model: AiModel | undefined, level: 0 | 1 | 2): string | undefined {
  if (!model?.defaultEffort || level === 1) return undefined;
  const index = model.efforts.indexOf(model.defaultEffort);
  return index < 0 ? undefined : model.efforts[index + level - 1];
}

export const DEFAULT_STAGE_MINUTES = 20;
export const MAX_STAGE_MINUTES = Math.floor(2_147_483_647 / 60_000);

export function validPresetSettings(value: unknown): value is PresetSettings | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([k, v]) => {
    if (v === undefined) return true;
    if (k === "autoSkills" || k === "readOnly" || k === "webSearch") return typeof v === "boolean";
    if (k === "stageMinutes") return Number.isInteger(v) && v >= 1 && v <= MAX_STAGE_MINUTES;
    if (k === "model" || k === "effort") return typeof v === "string" && !!v.trim() && !/\s/.test(v);
    return k === "workDir" && typeof v === "string" && !!v.trim() && !v.includes("\0");
  });
}
