import { errText } from "./errText";
import type { CubeSpaceApi, Skill } from "@cubespace/protocol";

// 스킬 줄에 적는 종류
export const skillKind = (k: Skill): string => (k.source === "pc" ? "내 PC" : "스킬");

// 오프라인이면 단계에 연결한 뒤 설치할 수 있다. 그 밖의 설치 오류는 호출자가 표시한다.
export async function prepareSkill(api: CubeSpaceApi, id: string): Promise<string | undefined> {
  try {
    await api.installSkill(id);
  } catch (e) {
    const message = errText(e);
    if (message.includes("지금은 받을 수 없어요")) return message;
    throw e;
  }
}

// 목록 스킬의 desc는 내부 보안 판정문이라 용도로 쓰지 않는다
export const skillPurpose = (skill: Skill): string | undefined =>
  skill.purpose || skill.title || (skill.source === "pc" ? skill.desc : undefined) || undefined;

export const skillCategory = (skill: Skill) => skill.category?.trim() || "미분류";
export function skillOrigin(skill: Skill): string {
  if (skill.source === "pc") return "내 PC";
  if (!skill.url) return "출처 미확인";
  try {
    const url = new URL(skill.url);
    if (url.protocol === "https:") {
      if (url.hostname !== "github.com") return url.hostname;
      const repo = url.pathname.match(/^\/([a-z0-9-]+\/[a-z0-9_.-]+)(?:\/|$)/i)?.[1];
      if (repo) return repo.toLowerCase();
    }
  } catch {
    // 이전에 저장된 항목의 원본 주소가 잘못되어도 목록에서는 찾을 수 있게 한다.
  }
  return "출처 미확인";
}
