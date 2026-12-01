import type { Skill } from "@cubespace/protocol";

// 스킬 줄에 적는 종류
export const skillKind = (k: Skill): string => (k.source === "pc" ? "내 PC" : "스킬");
