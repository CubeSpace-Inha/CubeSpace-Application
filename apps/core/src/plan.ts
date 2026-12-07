import { createHash } from "node:crypto";
import type { UsageDraft } from "@cubespace/protocol";

const hash = (fields: unknown[]) => createHash("sha256").update(JSON.stringify(fields)).digest("hex");

// 새 초안은 사용자 정의 과정의 키·이름·권한 변경도 편집으로 센다.
export function draftHash(d: UsageDraft) {
  return hash([
    d.name,
    d.purpose,
    d.frame,
    d.priorities,
    d.stages.map((s) => [s.key, s.title, s.access, s.tasks, s.skills]),
  ]);
}

export function draftEdited(d: UsageDraft, original: string): boolean {
  if (draftHash(d) === original) return false;
  // 기존 저장본은 이름·태도·할 일·스킬만으로 만든 해시를 담고 있다.
  return hash([d.name, d.priorities, d.stages.map((s) => [s.tasks, s.skills])]) !== original;
}
