import type { Deps } from "./handler";
import { fail, installOf, json } from "./http";

export async function postSkillLikes(d: Deps, body: unknown, req: Request): Promise<Response> {
  const installId = await installOf(req, d.repo);
  if (!installId) return fail(401, "auth");
  if (!Array.isArray(body) || !body.every((id): id is string => typeof id === "string")) return fail(400, "bad");

  // 서버 목록이 앱보다 먼저 바뀌어도 나머지 공개 스킬의 선택은 그대로 받는다.
  const visible = new Set(d.library.skills.filter((s) => !s.state).map((s) => s.id));
  const selection = [...new Set(body.filter((id) => visible.has(id)))];
  return json(200, await d.repo.syncSkillLikes(installId, selection, [...visible]));
}
