import { createHmac } from "node:crypto";
import type { InstallRes } from "@cubespace/protocol";
import type { Ctx, Deps } from "./handler";
import { dayOf, fail, json, keyHash } from "./http";

export async function postInstall(d: Deps, ctx: Ctx): Promise<Response> {
  const day = dayOf(ctx.now);
  // IP 원문은 남기지 않는다. 날을 섞고 서버 비밀로 HMAC해 IPv4를 무차별 대입으로 되짚지 못하게 한다
  const ip = createHmac("sha256", d.ipSecret).update(`${day}:${ctx.ip}`).digest("hex");
  if (!(await d.repo.take(day, "installIp", ip, d.limits.installsPerIpDay))) return fail(429, "limit");
  const key = d.newKey();
  await d.repo.addInstall(d.newId(), keyHash(key), ctx.now);
  return json(201, { key } satisfies InstallRes);
}
