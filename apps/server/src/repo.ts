import { memoryGuides } from "./guideRepo";
import type {
  GuideCommand,
  GuideShelf,
  FeedbackLine,
  SkillLikeCounts,
  UsageDraft,
  WorkSize,
} from "@cubespace/protocol";

export type Day = string;
export type UsageKind = "installIp" | "draftKey" | "revisionKey" | "llm";
export type DraftRow = {
  planId: string;
  installId: string;
  promptVersion: string;
  libraryVersion: string;
  size: WorkSize;
  frame: string;
  skills: string[];
  purpose: string | null;
  draft: UsageDraft | null;
  at: number;
};
export type FeedbackRow = {
  id: string;
  installId: string;
  planId: string | null;
  promptVersion: string | null;
  edited: boolean | null;
  frame: string;
  frameVersion: number;
  items: FeedbackLine[];
  at: number;
};
export type Repo = {
  guides(owner: string, cmd: GuideCommand): Promise<GuideShelf | null>;
  addInstall(id: string, keyHash: string, at: number): Promise<void>;
  installOf(keyHash: string): Promise<string | null>;
  syncSkillLikes(installId: string, selection: string[], publicIds: string[]): Promise<SkillLikeCounts>;
  count(day: Day, kind: UsageKind, subject: string): Promise<{ n: number; tokens: number }>;
  take(day: Day, kind: UsageKind, subject: string, limit: number): Promise<boolean>;
  bump(day: Day, kind: UsageKind, subject: string, n: number, tokens: number): Promise<void>;
  addDraft(row: DraftRow): Promise<void>;
  draftOwner(planId: string): Promise<string | null>;
  addFeedback(row: FeedbackRow): Promise<void>;
};

// 시험용 메모리 구현. 행은 복사해 담아 넣은 뒤 부른 쪽이 고쳐도 남은 기록이 바뀌지 않는다(DB처럼)
export function memoryRepo(): Repo & { dump(): unknown } {
  const installs = new Map<string, { id: string; keyHash: string; at: number }>();
  const usage = new Map<string, { day: Day; kind: UsageKind; subject: string; n: number; tokens: number }>();
  const likes = new Map<string, Set<string>>();
  const drafts = new Map<string, DraftRow>();
  const feedback = new Map<string, FeedbackRow>();
  const cell = (day: Day, kind: UsageKind, subject: string) => JSON.stringify([day, kind, subject]);
  const row = (day: Day, kind: UsageKind, subject: string) =>
    usage.get(cell(day, kind, subject)) ?? { day, kind, subject, n: 0, tokens: 0 };

  return {
    guides: memoryGuides(),
    async addInstall(id, keyHash, at) {
      installs.set(keyHash, { id, keyHash, at });
    },
    async installOf(keyHash) {
      return installs.get(keyHash)?.id ?? null;
    },
    async syncSkillLikes(installId, selection, publicIds) {
      likes.set(installId, new Set(selection));
      const visible = new Set(publicIds);
      const counts = new Map<string, number>();
      for (const ids of likes.values()) {
        for (const id of ids) {
          if (visible.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
        }
      }
      return Object.fromEntries(counts);
    },
    async count(day, kind, subject) {
      const r = row(day, kind, subject);
      return { n: r.n, tokens: r.tokens };
    },
    // await 없이 읽고 쓰므로 동시에 불러도 사이에 다른 호출이 끼지 않는다
    async take(day, kind, subject, limit) {
      const r = row(day, kind, subject);
      if (r.n >= limit) return false;
      usage.set(cell(day, kind, subject), { ...r, n: r.n + 1 });
      return true;
    },
    async bump(day, kind, subject, n, tokens) {
      const r = row(day, kind, subject);
      usage.set(cell(day, kind, subject), { ...r, n: r.n + n, tokens: r.tokens + tokens });
    },
    async addDraft(d) {
      drafts.set(d.planId, structuredClone(d));
    },
    async draftOwner(planId) {
      return drafts.get(planId)?.installId ?? null;
    },
    async addFeedback(f) {
      if (!feedback.has(f.id)) feedback.set(f.id, structuredClone(f));
    },
    dump: () => ({
      installs: [...installs.values()],
      usage: [...usage.values()],
      drafts: [...drafts.values()],
      feedback: [...feedback.values()],
    }),
  };
}
