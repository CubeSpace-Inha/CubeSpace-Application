import {
  draftFrom,
  isGuideBody,
  PURPOSE_MAX,
  type DraftModel,
  type DraftReq,
  type DraftRes,
} from "@cubespace/protocol";
import { DRAFT_V2 } from "../prompts/draftV1";
import type { Ctx, Deps } from "./handler";
import { dayOf, fail, installOf, json } from "./http";
import { LlmError } from "./llm";

const MODEL_COUNT = 30;
const EFFORT_COUNT = 10;
const word = (v: unknown): v is string => typeof v === "string" && !!v.trim() && v.length <= 80 && !/\s/.test(v);

function modelsOf(v: unknown): DraftModel[] | null {
  if (!Array.isArray(v) || v.length > MODEL_COUNT) return null;
  const out: DraftModel[] = [];
  for (const m of v) {
    if (!m || typeof m !== "object") return null;
    const { model, efforts } = m as Record<string, unknown>;
    if (!word(model) || !Array.isArray(efforts) || efforts.length > EFFORT_COUNT || !efforts.every(word)) return null;
    out.push({ model, efforts: efforts as string[] });
  }
  return out;
}

function parseReq(body: unknown): DraftReq | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.purpose !== "string" || (b.size !== "big" && b.size !== "small")) return null;
  if (typeof b.log !== "boolean" || typeof b.consent !== "boolean") return null;
  if (b.defaultGuide !== undefined && !isGuideBody(b.defaultGuide)) return null;
  const purpose = b.purpose.trim();
  if (purpose.length < 1 || purpose.length > PURPOSE_MAX) return null;
  const models = b.models === undefined ? undefined : modelsOf(b.models);
  if (models === null) return null;
  return {
    purpose,
    size: b.size,
    log: b.log,
    consent: b.consent,
    defaultGuide: b.defaultGuide,
    ...(b.customStages === true && { customStages: true }),
    ...(models?.length && { models }),
  };
}

export async function postDraft(d: Deps, body: unknown, req: Request, ctx: Ctx): Promise<Response> {
  const installId = await installOf(req, d.repo);
  if (!installId) return fail(401, "auth");
  const r = parseReq(body);
  if (!r) return fail(400, "bad");

  const day = dayOf(ctx.now);
  // 토큰 상한은 부르기 전에 보고 끝난 뒤 더하는 무른 상한이다(동시 요청만큼 넘을 수 있다)
  if ((await d.repo.count(day, "llm", "all")).tokens >= d.limits.llmTokensPerDay) return fail(429, "limit");
  if (!(await d.repo.take(day, "draftKey", installId, d.limits.draftsPerKeyDay))) return fail(429, "limit");

  const prompt = r.customStages ? DRAFT_V2 : d.prompt;
  let answer: { value: unknown; tokens: number };
  try {
    const ask = prompt.ask(
      r.purpose,
      r.size,
      d.library.frames,
      d.library.skills,
      r.customStages ? r.models : undefined,
    );
    answer = await d.llm.ask(
      r.defaultGuide ? { ...ask, user: `${ask.user}\n\n사용자의 기본 작업 지침:\n${r.defaultGuide}` } : ask,
    );
  } catch (e) {
    // 답이 와서 토큰을 썼으면 실패여도 센다. LlmError든 다른 오류든 원본은 로그에 싣지 않는다
    if (e instanceof LlmError && e.tokens > 0) await d.repo.bump(day, "llm", "all", 1, e.tokens);
    return fail(502, "llm");
  }
  await d.repo.bump(day, "llm", "all", 1, answer.tokens);

  const usable = new Set(
    d.library.skills.filter((s) => s.state !== "hidden" && s.state !== "revoked").map((s) => s.id),
  );
  const draft = draftFrom(d.library.frames, answer.value, r.purpose, r.size, usable, r.customStages);
  if (!draft) return fail(502, "llm");

  if (r.customStages) {
    const writable = new Set(d.library.skills.filter((s) => s.access === "write").map((s) => s.id));
    for (const stage of draft.stages)
      if (stage.access === "read") stage.skills = stage.skills.filter((id) => !writable.has(id));
  }
  const planId = d.newId();
  // log가 꺼지면 행 자체를 만들지 않는다. 글과 초안 본문은 동의했을 때만 남긴다
  if (r.log) {
    try {
      await d.repo.addDraft({
        planId,
        installId,
        promptVersion: prompt.version,
        libraryVersion: d.library.version,
        size: r.size,
        frame: draft.frame,
        skills: [...new Set(draft.stages.flatMap((s) => s.skills))],
        purpose: r.consent ? r.purpose : null,
        draft: r.consent ? draft : null,
        at: ctx.now,
      });
    } catch {
      // 기록은 덤이다: 토큰을 쓴 초안은 그래도 돌려준다. 오류 글에는 용도 글이 섞일 수 있어 적지 않는다
    }
  }
  return json(200, {
    planId,
    promptVersion: prompt.version,
    libraryVersion: d.library.version,
    draft,
  } satisfies DraftRes);
}
