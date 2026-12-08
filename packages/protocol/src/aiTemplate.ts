import type { UsageDraft } from "./api";
import type { Snapshot } from "./snapshot";
import { validPresetSettings } from "./presetSettings";
import { NAME_MAX, validStageList } from "./usage";

export type AiTemplate = Pick<UsageDraft, "name" | "purpose" | "frame" | "priorities" | "runSettings" | "stages">;

export function isAiTemplate(value: unknown): value is AiTemplate {
  if (!value || typeof value !== "object") return false;
  const t = value as Partial<AiTemplate>;
  return (
    typeof t.name === "string" &&
    !!t.name.trim() &&
    t.name.length <= NAME_MAX &&
    typeof t.purpose === "string" &&
    typeof t.frame === "string" &&
    !!t.frame.trim() &&
    Array.isArray(t.priorities) &&
    t.priorities.every((p) => typeof p === "string") &&
    validPresetSettings(t.runSettings) &&
    validStageList(t.stages)
  );
}

export function addAiTemplate(s: Snapshot, title: string, d: UsageDraft): void {
  const name = title.trim();
  if (!name || name.length > NAME_MAX) throw new Error("템플릿 이름을 확인해 주세요.");
  if (s.aiTemplates.some((t) => t.name === name))
    throw new Error("같은 이름의 템플릿이 있어요. 다른 이름을 입력해 주세요.");
  if (!isAiTemplate({ ...d, name })) throw new Error("템플릿의 작업 설정과 단계별 할 일을 확인해 주세요.");
  if (!s.frames.some((f) => f.id === d.frame)) throw new Error("작업 틀을 찾을 수 없어요.");
  // 초안의 생성 기록과 저장본의 판·큐브 배정은 템플릿에 담지 않는다.
  s.aiTemplates.push(
    structuredClone({
      name,
      purpose: d.purpose,
      frame: d.frame,
      priorities: d.priorities,
      ...(d.runSettings && { runSettings: d.runSettings }),
      stages: d.stages.map(({ key, title, access, tasks, skills }) => ({ key, title, access, tasks, skills })),
    }),
  );
}
