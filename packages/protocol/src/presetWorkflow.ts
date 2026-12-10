import { stageRunSettings, validPresetSettings } from "./presetSettings";
import type {
  CubeSpaceApi,
  PresetMessage,
  PresetRevision,
  PresetReview,
  ReviewItem,
  UsageDraft,
  WorkSize,
} from "./api";
import type { Skill, Snapshot, Usage } from "./snapshot";
import { checkPic } from "./pic";
import { cleanPlan } from "./cloud";
import { draftFromSample } from "./library";
import { stageIssues } from "./usage";

export type PresetAssistant = {
  revise(draft: UsageDraft, messages: PresetMessage[], skills: Skill[]): Promise<PresetRevision>;
  review(draft: UsageDraft, skills: Skill[]): Promise<Pick<PresetReview, "errors" | "suggestions">>;
};

// 옛 서버는 글자 배열로 답하므로 글자는 답이 필요한 항목으로 읽는다. 알 수 없는 값은 버린다.
export function reviewItems(raw: unknown): ReviewItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x): ReviewItem[] => {
    if (typeof x === "string") return x.trim() ? [{ text: x, kind: "ask" }] : [];
    if (!x || typeof x !== "object") return [];
    const { text, kind, question } = x as Record<string, unknown>;
    if (typeof text !== "string" || !text.trim()) return [];
    return [
      {
        text,
        kind: kind === "apply" ? "apply" : "ask",
        ...(typeof question === "string" && question.trim() ? { question } : {}),
      },
    ];
  });
}

// 검토 내용과 저장할 필드를 같은 모양으로 묶는다. 저장본의 실행 지시문이나 클라이언트 전용 값은 받지 않는다.
export function presetContent(d: UsageDraft): UsageDraft {
  return {
    ...(cleanPlan(d.plan) && { plan: cleanPlan(d.plan) }),
    ...(d.runSettings ? { runSettings: { ...d.runSettings } } : {}),
    name: d.name,
    purpose: d.purpose,
    frame: d.frame,
    priorities: d.priorities,
    flags: d.flags,
    ...(d.led ? { led: d.led } : {}),
    stages: d.stages.map((st) => ({
      key: st.key,
      title: st.title,
      access: st.access,
      tasks: st.tasks,
      skills: st.skills,
      ...stageRunSettings(st),
    })),
  };
}

export function presetWorkflow(
  snapshot: () => Snapshot,
  assistant: PresetAssistant | undefined,
  persist: (d: UsageDraft, old: Usage | undefined, reviewed: boolean) => string,
  generate?: (purpose: string, size: WorkSize) => Promise<UsageDraft>,
): Pick<CubeSpaceApi, "draftUsage" | "reviseUsage" | "reviewUsage" | "saveUsage"> {
  type Receipt = { content: string; id?: string; version?: number; saved?: string };
  const receipts = new Map<string, Receipt>();
  function connected() {
    if (!assistant || !snapshot().cloud.on) throw new Error("첨삭과 검토는 서버에 연결해야 해요");
    return assistant;
  }
  function existing(id?: string) {
    if (!id) return undefined;
    const u = snapshot().usages.find((x) => x.id === id);
    if (!u) throw new Error("없는 프리셋이에요");
    return u;
  }
  function checkVersion(id?: string, version?: number) {
    const u = existing(id);
    if (u?.version !== (version ?? undefined))
      throw new Error("저장된 판이 바뀌었어요. 최신 프리셋을 다시 열어 주세요");
    return u;
  }
  const allowedSkills = () => {
    const s = snapshot();
    return s.skills.filter(
      (k) => k.state !== "hidden" && k.state !== "revoked" && !s.settings.prefs.blockedSkills.includes(k.id),
    );
  };
  function omitBlocked(draft: UsageDraft): UsageDraft {
    const blocked = snapshot().settings.prefs.blockedSkills;
    return {
      ...draft,
      stages: draft.stages.map((st) => ({ ...st, skills: st.skills.filter((id) => !blocked.includes(id)) })),
    };
  }
  return {
    async draftUsage(purpose, size, settings) {
      if (!validPresetSettings(settings)) throw new Error("작업 설정을 확인해 주세요.");
      const result = generate ? await generate(purpose, size) : draftFromSample(snapshot().frames, purpose, size);
      const catalog = allowedSkills().filter((skill) => skill.source === "list");
      return {
        ...result,
        ...(settings && { runSettings: { ...settings } }),
        stages: omitBlocked(result).stages.map((st) => {
          const access = settings?.readOnly ? "read" : st.access;
          const skills = st.skills.filter((id) =>
            catalog.some((k) => k.id === id && (access === "write" || k.access === "read")),
          );
          return { ...st, access, skills: settings?.autoSkills === false ? [] : [...new Set(skills)] };
        }),
      };
    },
    async reviseUsage(d, messages) {
      if (!validPresetSettings(d.runSettings)) throw new Error("작업 설정을 확인해 주세요.");
      const result = await connected().revise(omitBlocked(presetContent(d)), messages, allowedSkills());
      connected();
      return result.draft ? { ...result, draft: omitBlocked(result.draft) } : result;
    },
    async reviewUsage(draft, id, version) {
      const d = structuredClone(presetContent(draft));
      const base = checkVersion(id, version);
      const writes = d.stages
        .filter((st) => st.access === "write" && base?.stages.find((old) => old.key === st.key)?.access !== "write")
        .map((st) => st.title);
      const errors: ReviewItem[] = stageIssues(d, snapshot().skills).map((text) => ({ text, kind: "apply" }));
      if (!snapshot().frames.some((f) => f.id === d.frame))
        errors.push({ text: "작업 틀을 확인해 주세요.", kind: "ask" });
      if (errors.length) return { errors, suggestions: [], writes };
      const advice = await connected().review(omitBlocked(d), allowedSkills());
      connected();
      checkVersion(id, version);
      const result = { ...advice, writes };
      if (result.errors.length) return result;
      const token = crypto.randomUUID();
      if (receipts.size >= 128) receipts.delete(receipts.keys().next().value!);
      receipts.set(token, { content: JSON.stringify(d), id: id ?? undefined, version: base?.version });
      return { ...result, token };
    },
    async saveUsage(draft, id, token) {
      const d = presetContent(draft);
      if (draft.led !== undefined && !checkPic(draft.led)) throw new Error("그림 모양이 틀림");
      const receipt = token ? receipts.get(token) : undefined;
      if (token && receipt && receipt.id === (id ?? undefined) && receipt.content === JSON.stringify(d)) {
        if (receipt.saved) return receipt.saved;
        const old = checkVersion(id, receipt.version);
        const issues = stageIssues(d, snapshot().skills);
        if (issues.length) throw new Error(issues.join("\n") + "\n현재 초안을 다시 검토해 주세요");
        receipt.saved = persist(d, old, true);
        return receipt.saved;
      }
      // 저장본의 LED만 바꾸는 기존 경로는 실행할 내용이 완전히 같을 때만 허용한다.
      const old = existing(id);
      if (
        !token &&
        old &&
        JSON.stringify({ ...presetContent(old), led: undefined }) === JSON.stringify({ ...d, led: undefined })
      ) {
        return JSON.stringify(old.led) === JSON.stringify(d.led) ? old.id : persist(d, old, false);
      }
      throw new Error("현재 초안을 다시 검토해 주세요");
    },
  };
}
