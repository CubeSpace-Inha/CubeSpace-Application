import type { InstallRes } from "@cubespace/protocol";
import type { Ctx, Deps } from "./handler";
import { dayOf, fail, json, keyHash, sha256 } from "./http";

export async function postInstall(d: Deps, ctx: Ctx): Promise<Response> {
  const day = dayOf(ctx.now);
  // IP 원문은 남기지 않는다. 날을 섞어 날마다 다른 칸이 되게 한다
  const ip = sha256(`${day}:${ctx.ip}`);
  if (!(await d.repo.take(day, "installIp", ip, d.limits.installsPerIpDay))) return fail(429, "limit");
  const key = d.newKey();
  await d.repo.addInstall(d.newId(), keyHash(key), ctx.now);
  return json(201, { key } satisfies InstallRes);
}
