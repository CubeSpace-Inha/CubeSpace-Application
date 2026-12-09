import { appliedGuideBody, isGuideCommand } from "@cubespace/protocol";
import type { Deps } from "./handler";
import { fail, installOf, json } from "./http";

export async function postGuides(d: Deps, body: unknown, req: Request): Promise<Response> {
  const owner = await installOf(req, d.repo);
  if (!owner) return fail(401, "auth");
  if (!isGuideCommand(body)) return fail(400, "bad");
  if (body.kind === "apply" && appliedGuideBody(body) === null) return fail(400, "bad");
  const shelf = await d.repo.guides(owner, body);
  if (shelf) return json(200, shelf);
  return body.kind === "apply" ? fail(409, "conflict") : fail(404, "notFound");
}
