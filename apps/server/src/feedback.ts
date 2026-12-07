import { FEEDBACK_MAX, type FeedbackKind, type FeedbackLine, type FeedbackReq } from "@cubespace/protocol";
import type { Ctx, Deps } from "./handler";
import { fail, installOf } from "./http";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS: readonly string[] = ["good", "bad", "bug", "conflict"];

// 지금 판 이하의 1 이상 정수인지 본다
const versionOk = (v: unknown, now: number | undefined): v is number =>
  now !== undefined && typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= now;

// 아는 칸만 새 객체로 옮긴다. 자유 글이 저장소에 닿을 길을 막으려고 문자열은 모양 · 목록으로만 받는다
function parseReq(body: unknown, d: Deps): FeedbackReq | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.id !== "string" || !UUID.test(b.id)) return null;
  if (typeof b.frame !== "string") return null;
  const frame = d.library.frames.find((f) => f.id === b.frame);
  if (!frame || !versionOk(b.frameVersion, frame.version)) return null;
  if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > FEEDBACK_MAX) return null;

  const skills = new Map(d.library.skills.map((s) => [s.id, s.version]));
  const items: FeedbackLine[] = [];
  for (const raw of b.items as unknown[]) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const it = raw as Record<string, unknown>;
    if (typeof it.skill !== "string" || !skills.has(it.skill)) return null;
    if (!versionOk(it.version, skills.get(it.skill))) return null;
    if (typeof it.kind !== "string" || !KINDS.includes(it.kind)) return null;
    const line: FeedbackLine = { skill: it.skill, version: it.version, kind: it.kind as FeedbackKind };
    if (it.kind === "conflict") {
      if (typeof it.with !== "string" || it.with === it.skill || !skills.has(it.with)) return null;
      line.with = it.with;
    } else if (it.with !== undefined) return null;
    items.push(line);
  }

  const r: FeedbackReq = { id: b.id, frame: frame.id, frameVersion: b.frameVersion, items };
  if (b.planId !== undefined) {
    if (typeof b.planId !== "string" || !UUID.test(b.planId)) return null;
    r.planId = b.planId;
  }
  if (b.promptVersion !== undefined) {
    if (typeof b.promptVersion !== "string" || !d.promptVersions.includes(b.promptVersion)) return null;
    r.promptVersion = b.promptVersion;
  }
  if (b.edited !== undefined) {
    if (typeof b.edited !== "boolean") return null;
    r.edited = b.edited;
  }
  return r;
}

export async function postFeedback(d: Deps, body: unknown, req: Request, ctx: Ctx): Promise<Response> {
  const installId = await installOf(req, d.repo);
  if (!installId) return fail(401, "auth");
  const r = parseReq(body, d);
  if (!r) return fail(400, "bad");

  // 남의 계획 id · 기록 없는 계획 id는 거절하지 않고 비운다(평가 자체는 쓸모가 있다)
  const planId = r.planId && (await d.repo.draftOwner(r.planId)) === installId ? r.planId : null;
  await d.repo.addFeedback({
    id: r.id,
    installId,
    planId,
    promptVersion: r.promptVersion ?? null,
    edited: r.edited ?? null,
    frame: r.frame,
    frameVersion: r.frameVersion,
    items: r.items,
    at: ctx.now,
  });
  return new Response(null, { status: 204 });
}
