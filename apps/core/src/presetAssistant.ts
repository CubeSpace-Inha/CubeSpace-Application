import { randomUUID } from "node:crypto";
import {
  NAME_MAX,
  TASK_MAX,
  reviewItems,
  stageRunSettings,
  type PresetAssistant,
  type PresetRevision,
  type Skill,
  type UsageDraft,
} from "@cubespace/protocol";
import type { Cloud } from "./cloud";
function invalid(): never {
  throw new Error("서버가 답을 끝내지 못했어요. 다시 해 주세요");
}
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
function nonempty(v: unknown, max = Infinity): string {
  if (typeof v !== "string" || !v.trim() || v.trim().length > max) return invalid();
  return v.trim();
}
function list(v: unknown, max = Infinity): string[] {
  if (!Array.isArray(v)) return invalid();
  return v.map((x) => nonempty(x, max));
}
const skillInfo = (skills: Skill[]) => skills.map(({ id, name, desc, access }) => ({ id, name, desc, access }));
function content({ name, purpose, frame, priorities, stages }: UsageDraft) {
  return {
    name,
    purpose,
    frame,
    priorities,
    // 서버 단계 스키마는 모르는 항목을 400으로 거절하므로 model · effort는 보내지 않는다
    stages: stages.map(({ key, title, access, tasks, skills }) => ({ key, title, access, tasks, skills })),
  };
}

function applyRevision(d: UsageDraft, raw: unknown, skills: Skill[]): PresetRevision {
  if (!record(raw) || !Array.isArray(raw.stageEdits)) return invalid();
  const reply = nonempty(raw.reply);
  const remove = list(raw.removeKeys);
  const stages = new Map(d.stages.map((st) => [st.key, st]));
  const touched = new Set(remove);
  for (const key of remove) if (!stages.delete(key)) return invalid();
  for (const edit of raw.stageEdits) {
    if (!record(edit)) return invalid();
    const key = nonempty(edit.key);
    if (touched.has(key)) return invalid();
    touched.add(key);
    const old = stages.get(key);
    const title = old && edit.title === null ? old.title : nonempty(edit.title);
    const access = old && edit.access === null ? old.access : edit.access;
    if (access !== "read" && access !== "write") return invalid();
    const tasks = old && edit.tasks === null ? old.tasks : list(edit.tasks, TASK_MAX);
    const added = edit.skills == null || d.runSettings?.autoSkills === false ? [] : list(edit.skills);
    if (added.some((id) => !skills.some((s) => s.id === id))) return invalid();
    const removed = new Set(
      edit.removeSkillIds == null || d.runSettings?.autoSkills === false ? [] : list(edit.removeSkillIds),
    );
    const compatible = added.filter((id) => access === "write" || skills.find((s) => s.id === id)?.access !== "write");
    const picked = [...(old?.skills ?? []), ...compatible].filter((id) => !removed.has(id));
    // 새 단계가 예전에 지운 단계의 큐브 배정을 물려받지 않게 실제 키는 앱이 만든다.
    stages.set(key, {
      key: old?.key ?? randomUUID(),
      title,
      access,
      tasks,
      skills: [...new Set(picked)],
      ...(old && stageRunSettings(old)),
    });
  }
  const order = raw.stageOrder === null ? [...stages.keys()] : list(raw.stageOrder);
  if (!order.length) throw new Error("프리셋에는 한 단계 이상 있어야 해요.");
  if (new Set(order).size !== stages.size || order.length !== stages.size || order.some((k) => !stages.has(k)))
    return invalid();
  const draft = {
    ...d,
    name: raw.name === null ? d.name : nonempty(raw.name, NAME_MAX),
    purpose: raw.purpose === null ? d.purpose : nonempty(raw.purpose),
    priorities: raw.priorities === null ? d.priorities : list(raw.priorities, 16),
    stages: order.map((k) => stages.get(k)!),
  };
  return { draft: JSON.stringify(draft) === JSON.stringify(d) ? null : draft, reply };
}

export function createPresetAssistant(
  cloud: Pick<Cloud, "revise" | "review">,
  defaultGuide?: () => string | undefined,
): PresetAssistant {
  return {
    async revise(d, messages, skills) {
      const attached = new Set(d.stages.flatMap((st) => st.skills));
      const autoSkills = d.runSettings?.autoSkills !== false;
      const available = skills.filter((s) => (autoSkills && s.source === "list") || attached.has(s.id));
      const result = await cloud.revise(
        {
          draft: content(d),
          defaultGuide: defaultGuide?.(),
          messages: messages.map(({ who, text, stageKey }) => ({ who, text, stageKey })),
          skills: skillInfo(available),
          autoSkills,
          readOnly: d.runSettings?.readOnly === true,
        },
        Date.now() + 120_000,
      );
      return applyRevision(d, result.revision, available);
    },
    async review(d, skills) {
      const attached = new Set(d.stages.flatMap((st) => st.skills));
      const result = await cloud.review(
        {
          draft: content(d),
          defaultGuide: defaultGuide?.(),
          skills: skillInfo(skills.filter((s) => attached.has(s.id))),
        },
        Date.now() + 120_000,
      );
      if (!Array.isArray(result.errors) || !Array.isArray(result.suggestions)) return invalid();
      return { errors: reviewItems(result.errors), suggestions: reviewItems(result.suggestions) };
    },
  };
}
