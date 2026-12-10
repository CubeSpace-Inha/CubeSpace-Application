import type { DraftPlan, ReviewItem, UsageDraft, WorkSize } from "./api";
import type { AiRun } from "./snapshot";

export const PURPOSE_MAX = 500; // 용도 글. core가 잘라 보내고 서버는 넘으면 400
export const FEEDBACK_MAX = 20;
export type FeedbackKind = "good" | "bad" | "bug" | "conflict"; // 만족 · 불만족 · 버그 · 충돌
export type FeedbackItem = { skill: string; kind: FeedbackKind; with?: string }; // 화면 → core. with = 충돌 상대(conflict일 때만)
export type FeedbackLine = FeedbackItem & { version: number }; // core → 서버. 읽은 사본의 판
export type FeedbackReq = {
  id: string; // 제출 uuid
  planId?: string;
  promptVersion?: string;
  edited?: boolean;
  frame: string;
  frameVersion: number;
  items: FeedbackLine[];
};
// 초안이 단계마다 고를 수 있는 모델과 그 모델이 지원하는 생각 세기
export type DraftModel = { model: string; efforts: string[] };
export type DraftReq = {
  customStages?: true;
  purpose: string;
  size: WorkSize;
  log: boolean;
  consent: boolean;
  defaultGuide?: string;
  models?: DraftModel[];
};
export type DraftRes = { planId: string; promptVersion: string; libraryVersion: string; draft: UsageDraft };
export type InstallRes = { key: string };
export type CloudErrorCode = "conflict" | "bad" | "auth" | "notFound" | "limit" | "llm" | "server";
export type SampleWhy = "off" | "down" | "limit" | "bad"; // 견본 초안의 까닭. 글은 화면이 붙인다

// 평가를 보낼 수 없는 까닭(없으면 null). 화면 가짜 API와 core가 같이 쓴다. 평가할 수 있는 스킬은 작업이 읽은 것뿐이다
const KINDS: readonly FeedbackKind[] = ["good", "bad", "bug", "conflict"];

export function checkFeedback(ai: AiRun | undefined, items: FeedbackItem[]): string | null {
  if (ai?.phase !== "done" && ai?.phase !== "fail") return "끝난 작업에만 평가를 보낼 수 있어요";
  if (ai.rated) return "이미 평가를 보냈어요";
  if (items.length === 0 || items.length > FEEDBACK_MAX) return "평가할 스킬을 골라 주세요";
  const read = new Set(ai.read.map((r) => r.id));
  const seen = new Set<string>();
  for (const it of items) {
    const ok =
      KINDS.includes(it.kind) &&
      read.has(it.skill) &&
      !seen.has(it.skill) &&
      (it.kind === "conflict"
        ? it.with !== undefined && it.with !== it.skill && read.has(it.with)
        : it.with === undefined);
    if (!ok) return "평가가 잘못됐어요";
    seen.add(it.skill);
  }
  return null;
}

// 화면이 보낸 초안의 plan이 세 칸 모두 글일 때만 그 세 칸을 돌려준다(다른 칸은 버린다). 화면 가짜 API와 core가 같이 쓴다
export function cleanPlan(p: unknown): DraftPlan | undefined {
  const x = p as Record<string, unknown> | null | undefined;
  if (typeof x?.id !== "string" || typeof x.promptVersion !== "string" || typeof x.hash !== "string") return undefined;
  return { id: x.id, promptVersion: x.promptVersion, hash: x.hash };
}

export type ReviewReq = {
  defaultGuide?: string;
  draft: Pick<UsageDraft, "name" | "purpose" | "priorities" | "frame" | "stages">;
  skills: Pick<import("./snapshot").Skill, "id" | "name" | "desc" | "access">[];
};
export type ReviseReq = ReviewReq & {
  messages: import("./api").PresetMessage[];
  autoSkills: boolean;
  readOnly: boolean;
};
export type ReviewRes = { promptVersion: string; errors: ReviewItem[]; suggestions: ReviewItem[] };
export type ReviseRes = { promptVersion: string; revision: unknown };
