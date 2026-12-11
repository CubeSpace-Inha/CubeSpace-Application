import Ajv from "ajv";
import {
  isGuideBody,
  NAME_MAX,
  PURPOSE_MAX,
  PRIORITY_MAX,
  TASK_MAX,
  type ReviewRes,
  type ReviseReq,
  type ReviseRes,
} from "@cubespace/protocol";
import { rules } from "../prompts/presetSchema";
import { revision, reviseRules, reviseVersion } from "../prompts/revise-v1";
import { review, reviewRules, reviewVersion } from "../prompts/review-v1";
import * as v2 from "../prompts/review-v2";
import type { Ctx, Deps } from "./handler";
import { dayOf, fail, installOf, json } from "./http";
import { LlmError } from "./llm";

const validator = new Ajv({ logger: false });
const str = (maxLength: number) => ({ type: "string", minLength: 1, maxLength, pattern: "\\S" });
const arr = (items: object, maxItems: number, minItems = 0) => ({ type: "array", items, maxItems, minItems });
const obj = (properties: Record<string, object>, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const id = str(256);
const access = { enum: ["read", "write"] };
const stage = obj({ key: id, title: str(500), access, tasks: arr(str(TASK_MAX), 200), skills: arr(id, 200) });
const common = {
  draft: obj({
    name: str(NAME_MAX),
    purpose: str(PURPOSE_MAX),
    frame: id,
    priorities: arr(str(PRIORITY_MAX), 200),
    stages: arr(stage, 12, 1),
  }),
  skills: arr(obj({ id, name: str(500), desc: { type: "string", maxLength: 2000 }, access }), 200),
};
const message = obj({ who: { enum: ["a", "u"] }, text: str(2000), stageKey: id }, ["who", "text"]);
const request = (properties: Record<string, object>) =>
  obj({ ...properties, defaultGuide: { type: "string" } }, Object.keys(properties));
const reviseInput = validator.compile(
  request({ ...common, messages: arr(message, 40, 1), autoSkills: { type: "boolean" }, readOnly: { type: "boolean" } }),
);
const reviewInput = validator.compile(request(common));
const reviseOutput = validator.compile(revision);
const reviewOutput = validator.compile(review);
const reviewOutputV2 = validator.compile(v2.review);
type ReviewResV1 = Record<"errors" | "suggestions", string[]> & { promptVersion: string };

export async function postPreset(d: Deps, route: "revisions" | "reviews", body: unknown, req: Request, ctx: Ctx) {
  const install = await installOf(req, d.repo);
  if (!install) return fail(401, "auth");
  const editing = route === "revisions";
  // 옛 앱은 ?v=2 없이 부르므로 그때는 review-v1 기준과 글자 배열 답을 그대로 쓴다.
  const second = !editing && new URL(req.url).searchParams.get("v") === "2";
  if (!(editing ? reviseInput : reviewInput)(body)) return fail(400, "bad");
  const options = body as ReviseReq;
  if (options.defaultGuide !== undefined && !isGuideBody(options.defaultGuide)) return fail(400, "bad");
  const day = dayOf(ctx.now);
  if (
    (await d.repo.count(day, "llm", "all")).tokens >= d.limits.llmTokensPerDay ||
    !(await d.repo.take(day, "revisionKey", install, d.limits.revisionsPerKeyDay))
  )
    return fail(429, "limit");
  const instructions = editing
    ? [
        reviseRules,
        options.autoSkills ? "" : "기존 연결을 유지하고 새 단계의 스킬은 비워 둔다.",
        options.readOnly ? "모든 단계를 읽기 권한으로 유지한다." : "",
      ].join("\n")
    : second
      ? v2.reviewRules
      : reviewRules;
  let answer;
  try {
    answer = await d.llm.ask(
      {
        system: rules + "\n" + instructions,
        user: JSON.stringify(body),
        schema: editing ? revision : second ? v2.review : review,
      },
      { timeout: 100_000, maxTokens: 16384 },
    );
  } catch (e) {
    if (e instanceof LlmError && e.tokens > 0) await d.repo.bump(day, "llm", "all", 1, e.tokens);
    return fail(502, "llm");
  }
  await d.repo.bump(day, "llm", "all", 1, answer.tokens);
  if (editing && reviseOutput(answer.value))
    return json(200, { promptVersion: reviseVersion, revision: answer.value } satisfies ReviseRes);
  if (second && reviewOutputV2(answer.value))
    return json(200, {
      promptVersion: v2.reviewVersion,
      ...(answer.value as Pick<ReviewRes, "errors" | "suggestions">),
    } satisfies ReviewRes);
  if (!editing && !second && reviewOutput(answer.value))
    return json(200, {
      promptVersion: reviewVersion,
      ...(answer.value as Record<"errors" | "suggestions", string[]>),
    } satisfies ReviewResV1);
  return fail(502, "llm");
}
