import type { LibFrame, LibSkill } from "@cubespace/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_V1 } from "../prompts/draftV1";
import { DEFAULT_LIMITS } from "../src/config";
import { createHandler } from "../src/handler";
import { keyHash } from "../src/http";
import { loadLibrary } from "../src/library";
import type { DraftPrompt } from "../src/llm";
import { memoryRepo } from "../src/repo";
import { call, NOW, readLibraryFile } from "./helpers";

let logs: string[];
beforeEach(() => {
  logs = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" ")));
});
afterEach(() => vi.restoreAllMocks());

const raw = readLibraryFile("library.json") as { frames: LibFrame[]; skills: LibSkill[] };
const library = loadLibrary(raw);
const [S0, S1] = raw.skills.map((s) => s.id) as [string, string];
const FRAME = raw.frames[0]!;
const ID = "11111111-1111-4111-8111-111111111111";
const PLAN = "22222222-2222-4222-8222-222222222222";

const body = (o: Record<string, unknown> = {}) => ({
  id: ID,
  frame: FRAME.id,
  frameVersion: FRAME.version,
  items: [{ skill: S0, version: 1, kind: "good" }],
  ...o,
});

async function setup(o: { prompt?: DraftPrompt; promptVersions?: string[] } = {}) {
  const repo = memoryRepo();
  const handler = createHandler({
    repo,
    library,
    limits: DEFAULT_LIMITS,
    llm: { ask: () => Promise.reject(new Error("no")) },
    prompt: o.prompt ?? DRAFT_V1,
    promptVersions: o.promptVersions ?? [DRAFT_V1.version],
    newId: () => "x",
    newKey: () => "k",
    ipSecret: "test-ip-secret",
  });
  await repo.addInstall("inst-1", keyHash("good-key"), NOW);
  const send = (b: unknown, key: string | null = "good-key") =>
    call(handler, "POST", "/feedback", { body: b, key: key ?? undefined });
  const rows = () => (repo.dump() as { feedback: Record<string, unknown>[] }).feedback;
  return { repo, handler, send, rows };
}

describe("POST /feedback", () => {
  it("평가를 저장하고 204", async () => {
    const s = await setup();
    const res = await s.send(body({ planId: PLAN, promptVersion: DRAFT_V1.version, edited: true }));
    expect(res.status).toBe(204);
    expect(s.rows()).toHaveLength(1);
    expect(s.rows()[0]).toMatchObject({
      id: ID,
      installId: "inst-1",
      promptVersion: DRAFT_V1.version,
      edited: true,
      frame: FRAME.id,
      frameVersion: FRAME.version,
      items: [{ skill: S0, version: 1, kind: "good" }],
      at: NOW,
    });
    expect(logs).toContain("[server] POST feedback 204 -");
  });

  it("키가 없으면 401, 본문이 비면 400", async () => {
    const s = await setup();
    expect((await s.send(body(), null)).status).toBe(401);
    expect((await s.send(undefined)).status).toBe(400);
    expect(s.rows()).toEqual([]);
  });

  it("같은 제출 id를 두 번 보내도 한 번만 저장한다", async () => {
    const s = await setup();
    expect((await s.send(body())).status).toBe(204);
    expect((await s.send(body({ items: [{ skill: S1, version: 1, kind: "bad" }] }))).status).toBe(204);
    expect(s.rows()).toHaveLength(1);
    expect(s.rows()[0]).toMatchObject({ items: [{ skill: S0, version: 1, kind: "good" }] });
  });

  it("남의 planId · 기록 없는 planId는 비운 채 저장한다", async () => {
    const s = await setup();
    await s.repo.addDraft({
      planId: PLAN,
      installId: "other",
      promptVersion: "p",
      libraryVersion: "l",
      size: "big",
      frame: FRAME.id,
      skills: [],
      purpose: null,
      draft: null,
      at: NOW,
    });
    expect((await s.send(body({ planId: PLAN }))).status).toBe(204);
    const other = "33333333-3333-4333-8333-333333333333";
    expect((await s.send(body({ id: other, planId: "44444444-4444-4444-8444-444444444444" }))).status).toBe(204);
    expect(s.rows().map((r) => r.planId)).toEqual([null, null]);
  });

  it("내 planId는 그대로 저장하고, 계획 id 없는 평가도 받는다", async () => {
    const s = await setup();
    await s.repo.addDraft({
      planId: PLAN,
      installId: "inst-1",
      promptVersion: "p",
      libraryVersion: "l",
      size: "big",
      frame: FRAME.id,
      skills: [],
      purpose: null,
      draft: null,
      at: NOW,
    });
    expect((await s.send(body({ planId: PLAN }))).status).toBe(204);
    const other = "33333333-3333-4333-8333-333333333333";
    expect((await s.send(body({ id: other }))).status).toBe(204);
    expect(s.rows()[0]).toMatchObject({ planId: PLAN });
    expect(s.rows()[1]).toMatchObject({ planId: null, promptVersion: null, edited: null });
  });

  it("판이 0이거나 지금보다 크면 400", async () => {
    const s = await setup();
    for (const b of [
      body({ frameVersion: 0 }),
      body({ frameVersion: FRAME.version + 1 }),
      body({ items: [{ skill: S0, version: 0, kind: "good" }] }),
      body({ items: [{ skill: S0, version: raw.skills[0]!.version + 1, kind: "good" }] }),
      body({ items: [{ skill: S0, version: 1.5, kind: "good" }] }),
    ])
      expect((await s.send(b)).status).toBe(400);
    expect(s.rows()).toEqual([]);
  });

  it("모르는 스킬 · 틀 400", async () => {
    const s = await setup();
    expect((await s.send(body({ frame: "nope" }))).status).toBe(400);
    expect((await s.send(body({ items: [{ skill: "nope", version: 1, kind: "good" }] }))).status).toBe(400);
    expect((await s.send(body({ items: [{ skill: S0, version: 1, kind: "meh" }] }))).status).toBe(400);
  });

  it("with는 conflict일 때만, 다른 라이브러리 스킬이어야 한다", async () => {
    const s = await setup();
    const bad = (it: Record<string, unknown>) => s.send(body({ items: [{ skill: S0, version: 1, ...it }] }));
    expect((await bad({ kind: "conflict" })).status).toBe(400);
    expect((await bad({ kind: "conflict", with: S0 })).status).toBe(400);
    expect((await bad({ kind: "conflict", with: "nope" })).status).toBe(400);
    expect((await bad({ kind: "good", with: S1 })).status).toBe(400);
    expect((await bad({ kind: "conflict", with: S1 })).status).toBe(204);
    expect(s.rows()[0]).toMatchObject({ items: [{ skill: S0, version: 1, kind: "conflict", with: S1 }] });
  });

  it("21개 400, 0개 400, 20개 204", async () => {
    const s = await setup();
    const items = (n: number) => Array.from({ length: n }, () => ({ skill: S0, version: 1, kind: "good" }));
    expect((await s.send(body({ items: items(21) }))).status).toBe(400);
    expect((await s.send(body({ items: [] }))).status).toBe(400);
    expect((await s.send(body({ items: items(20) }))).status).toBe(204);
  });

  it("본문에 섞여 온 다른 칸은 저장하지 않는다", async () => {
    const s = await setup();
    const res = await s.send(
      body({
        task: "비밀-할일",
        workDir: "/비밀",
        items: [{ skill: S0, version: 1, kind: "good", task: "비밀-할일", workDir: "/비밀" }],
      }),
    );
    expect(res.status).toBe(204);
    const all = JSON.stringify(s.repo.dump());
    expect(all).not.toContain("비밀");
    expect(all).not.toContain("workDir");
  });

  it("지금 판이 아니어도 낸 적 있는 프롬프트 판의 평가는 받는다", async () => {
    const s = await setup({ prompt: { ...DRAFT_V1, version: "draft-v2" }, promptVersions: ["draft-v1", "draft-v2"] });
    expect((await s.send(body({ promptVersion: "draft-v1" }))).status).toBe(204);
    const other = "33333333-3333-4333-8333-333333333333";
    expect((await s.send(body({ id: other, promptVersion: "draft-v9" }))).status).toBe(400);
    expect(s.rows().map((r) => r.promptVersion)).toEqual(["draft-v1"]);
  });

  it("모르는 프롬프트 판 · uuid가 아닌 planId · id는 400", async () => {
    const s = await setup();
    expect((await s.send(body({ promptVersion: "비밀-판" }))).status).toBe(400);
    expect((await s.send(body({ planId: "비밀-계획" }))).status).toBe(400);
    expect((await s.send(body({ id: "비밀-제출" }))).status).toBe(400);
    expect((await s.send(body({ edited: "yes" }))).status).toBe(400);
    expect(s.rows()).toEqual([]);
  });
});
