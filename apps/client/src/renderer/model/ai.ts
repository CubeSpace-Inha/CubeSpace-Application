import type { Cube, Profile, Snapshot } from "@cubespace/protocol";
import { onPad, profOf } from "./home";

// 스냅샷 → AI 모드 화면에 그릴 값. 시안 pad-home.html의 aiIssues 규칙.

export type Effort = "light" | "balanced" | "thorough";
export const EFFORTS: [Effort, string][] = [
  ["light", "가볍게"],
  ["balanced", "균형"],
  ["thorough", "꼼꼼하게"],
];

// 슬롯 색(시안 CUBE_COL). 목록의 배정 표시용
const CUBE_COL = ["#7c5cff", "#12b5d6", "#f0457a", "#ff8a1f", "#22c55e", "#eab308"];
export const cubeCol = (c: Cube) => CUBE_COL[c.slot % 6]!;
export const linked = (c: Cube) => c.link === "up";

// AI 후보: 패드 위 · AI 모드 · 구성 있음
export const candidates = (s: Snapshot) => s.cubes.filter((c) => onPad(c) && c.mode === "ai" && c.ai);
export const candProfiles = (s: Snapshot) =>
  candidates(s)
    .map((c) => profOf(s, c))
    .filter((p): p is Profile => !!p);

export function aiIssues(s: Snapshot): string[] {
  const l = candProfiles(s);
  const pr = l.filter((p) => p.kind === "project").length;
  const ag = l.filter((p) => p.kind === "agent").length;
  const is: string[] = [];
  if (s.pad.session !== "up") is.push("패드 연결이 필요해요");
  if (pr !== 1) is.push(pr ? "프로젝트는 하나만 골라 주세요" : "프로젝트를 골라 주세요");
  if (!ag || ag > 2) is.push(ag ? "에이전트는 최대 2개예요" : "구현 에이전트를 골라 주세요");
  return is;
}
