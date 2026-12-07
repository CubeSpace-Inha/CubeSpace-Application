import { createHash } from "node:crypto";

// 서버가 준 초안의 내용 해시. 저장한 프리셋과 다르면 사용자가 고친 것이다(평가의 edited)
export function draftHash(d: { name: string; priorities: string[]; stages: { tasks: string[]; skills: string[] }[] }) {
  const body = JSON.stringify([d.name, d.priorities, d.stages.map((s) => [s.tasks, s.skills])]);
  return createHash("sha256").update(body).digest("hex");
}
