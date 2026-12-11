import type { DraftRes, LibFrame, LibSkill } from "@cubespace/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_V1 } from "../prompts/draftV1";
import { DEFAULT_LIMITS, type Limits } from "../src/config";
import { createHandler } from "../src/handler";
import { dayOf, keyHash } from "../src/http";
import { loadLibrary } from "../src/library";
import { LlmError, type DraftAsk, type Llm } from "../src/llm";
import { memoryRepo } from "../src/repo";
import { call, NOW, readLibraryFile } from "./helpers";

let logs: string[];
beforeEach(() => {
  logs = [];
  const keep = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
  vi.spyOn(console, "log").mockImplementation(keep);
  vi.spyOn(console, "error").mockImplementation(keep);
  vi.spyOn(console, "warn").mockImplementation(keep);
});
afterEach(() => vi.restoreAllMocks());

const raw = readLibraryFile("library.json") as { frames: LibFrame[]; skills: LibSkill[] };
const [S0, S1, S2] = raw.skills.map((s) => s.id) as [string, string, string];
// lecture 틀 · 첫 스킬은 숨기고 둘째 스킬은 철회한다
const library = loadLibrary({
  frames: raw.frames.map((f) => (f.id === "lecture" ? { ...f, hidden: true } : f)),
  skills: raw.skills.map((s, i) => (i === 0 ? { ...s, state: "hidden" } : i === 1 ? { ...s, state: "revoked" } : s)),
});

const answer = (over: Record<string, unknown> = {}) => ({
  name: "블로그 만들기",
  frame: "dev",
  priorities: ["빠른 출시"],
  stages: [
    { tasks: ["목표 정리"], skills: [S2] },
    { tasks: ["구조 설계"], skills: [] },
    { tasks: ["코드 작성"], skills: [S2] },
    { tasks: ["결과 검토"], skills: [] },
  ],
  ...over,
});

const PURPOSE = "비밀스러운-용도-글";
const body = (o: Record<string, unknown> = {}) => ({ purpose: PURPOSE, size: "big", log: true, consent: true, ...o });

function setup(o: { value?: unknown; tokens?: number; limits?: Partial<Limits>; llm?: Llm } = {}) {
  const repo = memoryRepo();
  const asks: DraftAsk[] = [];
  const llm: Llm = o.llm ?? {
    ask: (a) => {
      asks.push(a);
      return Promise.resolve({ value: "value" in o ? o.value : answer(), tokens: o.tokens ?? 100 });
    },
  };
  let ids = 0;
  const handler = createHandler({
    repo,
    library,
    limits: { ...DEFAULT_LIMITS, ...o.limits },
    llm,
    prompt: DRAFT_V1,
    promptVersions: [DRAFT_V1.version],
    newId: () => `id-${++ids}`,
    newKey: () => "k",
    ipSecret: "test-ip-secret",
  });
  return { repo, handler, asks };
}

async function withKey(s: ReturnType<typeof setup>) {
  await s.repo.addInstall("inst-1", keyHash("good-key"), NOW);
  return "good-key";
}

const dump = (repo: ReturnType<typeof memoryRepo>) =>
  repo.dump() as {
    usage: { kind: string; subject: string; n: number; tokens: number }[];
    drafts: Record<string, unknown>[];
  };

describe("POST /drafts", () => {
  it("기본 지침은 사용자 메시지에만 포함하고 로그와 저장 기록에서 제외한다", async () => {
    const s = setup();
    const key = await withKey(s);
    const guide = "# 자료를 확인한다.";
    const res = await call(s.handler, "POST", "/drafts", { body: body({ defaultGuide: guide }), key });
    expect(res.status).toBe(200);
    expect(s.asks[0]!.user).toContain(guide);
    expect(s.asks[0]!.user).toContain(PURPOSE);
    expect(s.asks[0]!.system).not.toContain(guide);
    expect(JSON.stringify([s.repo.dump(), logs])).not.toContain(guide);
    for (const value of [false, " ", "가".repeat(12_001)])
      expect((await call(s.handler, "POST", "/drafts", { body: body({ defaultGuide: value }), key })).status).toBe(400);
    expect(s.asks).toHaveLength(1);
  });

  it("초안과 프롬프트 판 · 라이브러리 판을 돌려준다", async () => {
    const s = setup();
    const key = await withKey(s);
    const res = await call(s.handler, "POST", "/drafts", { body: body(), key });
    expect(res.status).toBe(200);
    const r = res.body as DraftRes;
    expect(r).toMatchObject({ planId: "id-1", promptVersion: "draft-v1", libraryVersion: library.version });
    expect(r.draft).toMatchObject({ frame: "dev", purpose: PURPOSE, name: "블로그 만들기" });
    expect(s.asks).toHaveLength(1);
    expect(s.asks[0]!.user).toContain(PURPOSE);
    expect(logs).toContain("[server] POST drafts 200 -");
  });

  it("models를 주면 단계마다 model · effort를 받는다", async () => {
    const models = [
      { model: "gpt-fast", efforts: ["low", "medium"] },
      { model: "gpt-deep", efforts: ["high", "xhigh"] },
    ];
    const value = answer({
      stages: [
        { title: "읽기", access: "read", tasks: ["조사"], skills: [], model: "gpt-fast", effort: "low" },
        { title: "쓰기", access: "write", tasks: ["작성"], skills: [], model: "gpt-deep", effort: "xhigh" },
      ],
    });
    const s = setup({ value });
    const key = await withKey(s);
    const res = await call(s.handler, "POST", "/drafts", { body: body({ customStages: true, models }), key });
    expect(res.status).toBe(200);
    const schema = JSON.stringify(s.asks[0]!.schema);
    expect(schema).toContain('"model":{"type":"string","enum":["gpt-fast","gpt-deep"]}');
    expect(schema).toContain('"effort":{"type":"string","enum":["low","medium","high","xhigh","max"]}');
    expect(s.asks[0]!.system).toContain("단계 난이도에 맞게 고른다");
    expect((res.body as DraftRes).draft.stages.map((x) => [x.model, x.effort])).toEqual([
      ["gpt-fast", "low"],
      ["gpt-deep", "xhigh"],
    ]);
    for (const bad of [
      Array.from({ length: 31 }, (_, i) => ({ model: `m${i}`, efforts: ["low"] })),
      [{ model: "m", efforts: Array.from({ length: 11 }, () => "low") }],
      [{ model: "", efforts: [] }],
      "gpt",
    ])
      expect((await call(s.handler, "POST", "/drafts", { body: body({ models: bad }), key })).status).toBe(400);
  });

  it("models가 없으면 스키마에 없다", async () => {
    const s = setup();
    const key = await withKey(s);
    await call(s.handler, "POST", "/drafts", { body: body({ customStages: true }), key });
    const schema = JSON.stringify(s.asks[0]!.schema);
    expect(schema).not.toContain('"model"');
    expect(schema).not.toContain('"effort"');
    expect(s.asks[0]!.system).not.toContain("단계 난이도에 맞게 고른다");
  });

  it("log가 꺼져 있으면 drafts에 아무것도 없고 usage 횟수 · 토큰만 오른다", async () => {
    const s = setup({ tokens: 123 });
    const key = await withKey(s);
    const res = await call(s.handler, "POST", "/drafts", { body: body({ log: false, consent: true }), key });
    expect(res.status).toBe(200);
    const d = dump(s.repo);
    expect(d.drafts).toEqual([]);
    expect(d.usage).toContainEqual(expect.objectContaining({ kind: "llm", subject: "all", n: 1, tokens: 123 }));
    expect(d.usage).toContainEqual(expect.objectContaining({ kind: "draftKey", subject: "inst-1", n: 1 }));
    expect(JSON.stringify(d)).not.toContain(PURPOSE);
  });

  it("log만 켜져 있으면 용도 글 · 초안 본문이 남지 않는다", async () => {
    const s = setup();
    const key = await withKey(s);
    await call(s.handler, "POST", "/drafts", { body: body({ log: true, consent: false }), key });
    const d = dump(s.repo);
    expect(d.drafts).toHaveLength(1);
    expect(d.drafts[0]).toMatchObject({
      installId: "inst-1",
      promptVersion: "draft-v1",
      size: "big",
      frame: "dev",
      skills: [S2],
      purpose: null,
      draft: null,
    });
    expect(JSON.stringify(s.repo.dump())).not.toContain(PURPOSE);
  });

  it("log와 consent가 모두 켜져 있으면 용도 글과 초안 본문을 남긴다", async () => {
    const s = setup();
    const key = await withKey(s);
    await call(s.handler, "POST", "/drafts", { body: body(), key });
    expect(dump(s.repo).drafts[0]).toMatchObject({
      purpose: PURPOSE,
      draft: expect.objectContaining({ frame: "dev", purpose: PURPOSE }),
    });
  });

  it("키가 없거나 모르면 401", async () => {
    const s = setup();
    await withKey(s);
    expect((await call(s.handler, "POST", "/drafts", { body: body() })).status).toBe(401);
    expect((await call(s.handler, "POST", "/drafts", { body: body(), key: "nope" })).status).toBe(401);
    expect(s.asks).toHaveLength(0);
    expect(logs).toContain("[server] POST drafts 401 auth");
  });

  it("키당 하루 한도를 넘으면 429이고 LLM을 부르지 않는다", async () => {
    const s = setup({ limits: { draftsPerKeyDay: 1 } });
    const key = await withKey(s);
    expect((await call(s.handler, "POST", "/drafts", { body: body(), key })).status).toBe(200);
    const res = await call(s.handler, "POST", "/drafts", { body: body(), key });
    expect(res).toMatchObject({ status: 429, body: { code: "limit" } });
    expect(s.asks).toHaveLength(1);
  });

  it("하루 토큰 상한을 넘으면 429", async () => {
    const s = setup({ tokens: 100, limits: { llmTokensPerDay: 100 } });
    const key = await withKey(s);
    expect((await call(s.handler, "POST", "/drafts", { body: body(), key })).status).toBe(200);
    expect((await call(s.handler, "POST", "/drafts", { body: body(), key })).status).toBe(429);
    expect(s.asks).toHaveLength(1);
    // 다음 날은 다시 열린다
    expect((await call(s.handler, "POST", "/drafts", { body: body(), key, now: NOW + 86_400_000 })).status).toBe(200);
    expect(dayOf(NOW)).not.toBe(dayOf(NOW + 86_400_000));
  });

  it("LLM이 토큰을 쓰고 실패해도 그 토큰이 하루 상한에 들어간다", async () => {
    let asked = 0;
    const llm: Llm = { ask: () => (asked++, Promise.reject(new LlmError(15))) };
    const s = setup({ llm, limits: { llmTokensPerDay: 15 } });
    const key = await withKey(s);
    expect(await call(s.handler, "POST", "/drafts", { body: body(), key })).toMatchObject({ status: 502 });
    expect(await call(s.handler, "POST", "/drafts", { body: body(), key })).toMatchObject({ status: 429 });
    expect(asked).toBe(1);
  });

  it("LLM이 던지면 502이고 로그에 원본 메시지가 없다", async () => {
    const boom = { ask: () => Promise.reject(Object.assign(new LlmError(), { cause: "원본-오류" })) };
    const plain = { ask: () => Promise.reject(new Error("원본-오류")) };
    for (const llm of [boom, plain]) {
      const s = setup({ llm });
      const key = await withKey(s);
      const res = await call(s.handler, "POST", "/drafts", { body: body(), key });
      expect(res).toMatchObject({ status: 502, body: { code: "llm" } });
      expect(dump(s.repo).drafts).toEqual([]);
    }
    expect(logs.join("\n")).not.toContain("원본-오류");
    expect(logs).toContain("[server] POST drafts 502 llm");
  });

  it("초안 기록을 남기지 못해도 200으로 초안을 주고 로그에 원본 오류가 없다", async () => {
    const s = setup();
    const key = await withKey(s);
    s.repo.addDraft = () => Promise.reject(new Error("원본-저장-오류"));
    const res = await call(s.handler, "POST", "/drafts", { body: body(), key });
    expect(res.status).toBe(200);
    expect((res.body as DraftRes).draft).toMatchObject({ frame: "dev", name: "블로그 만들기" });
    expect(logs.join("\n")).not.toContain("원본-저장-오류");
    expect(logs).toContain("[server] POST drafts 200 -");
  });

  it("LLM 답이 틀과 맞지 않으면 502", async () => {
    for (const value of [null, answer({ frame: "nope" }), answer({ frame: "lecture" }), answer({ frame: "quick" })]) {
      const s = setup({ value });
      const key = await withKey(s);
      const res = await call(s.handler, "POST", "/drafts", { body: body(), key });
      expect(res).toMatchObject({ status: 502, body: { code: "llm" } });
      expect(dump(s.repo).drafts).toEqual([]);
    }
  });

  it("숨긴 틀 · 숨긴 스킬 · 철회된 스킬은 프롬프트에 없다", async () => {
    const s = setup();
    const key = await withKey(s);
    await call(s.handler, "POST", "/drafts", { body: body(), key });
    const a = s.asks[0]!;
    expect(a.system).toContain('frame "dev"');
    expect(a.system).not.toContain('frame "lecture"');
    expect((a.schema.properties as { frame: { enum: string[] } }).frame.enum).toEqual(["dev"]);
    expect(a.user).not.toContain(S0);
    expect(a.user).not.toContain(S1);
    expect(a.user).toContain(S2);
  });

  it("숨긴 · 철회된 스킬 id를 LLM이 골라도 초안에서 빠진다", async () => {
    const v = answer();
    v.stages[0]!.skills = [S0, S1, S2];
    const s = setup({ value: v });
    const key = await withKey(s);
    const res = await call(s.handler, "POST", "/drafts", { body: body(), key });
    expect((res.body as DraftRes).draft.stages[0]!.skills).toEqual([S2]);
  });

  it("용도 글이 비었거나 500자를 넘으면 400", async () => {
    const s = setup();
    const key = await withKey(s);
    for (const purpose of ["", "   ", "가".repeat(501)]) {
      expect((await call(s.handler, "POST", "/drafts", { body: body({ purpose }), key })).status).toBe(400);
    }
    expect((await call(s.handler, "POST", "/drafts", { body: body({ purpose: "가".repeat(500) }), key })).status).toBe(
      200,
    );
    expect(s.asks).toHaveLength(1);
  });

  it("본문이 비었거나 틀린 모양이면 400 bad", async () => {
    const s = setup();
    const key = await withKey(s);
    for (const b of [undefined, "{", body({ size: "mid" }), body({ log: "yes" }), body({ consent: 1 }), [], 3]) {
      const res = await call(s.handler, "POST", "/drafts", { body: b, key });
      expect(res).toMatchObject({ status: 400, body: { code: "bad" } });
    }
    expect(s.asks).toHaveLength(0);
  });
});

it("새 앱은 서버에서 문장형 사용자 지정 단계를 받고 예전 앱은 기존 프롬프트를 쓴다", async () => {
  const stages = [
    { title: "근거 찾기", access: "read", tasks: ["주장의 근거가 되는 원본을 찾아 날짜를 확인한다."], skills: [] },
  ];
  const s = setup({ value: answer({ stages }) });
  const key = await withKey(s);
  const custom = await call(s.handler, "POST", "/drafts", { body: body({ customStages: true }), key });
  expect(custom.status).toBe(200);
  expect(custom.body as DraftRes).toMatchObject({
    promptVersion: "draft-v2",
    draft: { stages: [{ ...stages[0], key: "stage-1" }] },
  });
  expect((await call(s.handler, "POST", "/drafts", { body: body(), key })).status).toBe(502);
});

describe("POST /reviews?v=2", () => {
  const draft = {
    name: "편집",
    purpose: PURPOSE,
    frame: "dev",
    priorities: [],
    stages: [{ key: "a", title: "조사", tasks: ["조사"], skills: [], access: "read" }],
  };
  const items = {
    errors: [{ text: "조사 단계가 비어 있다", kind: "apply", question: "" }],
    suggestions: [{ text: "검증 단계 추가", kind: "ask", question: "어떤 기준으로 검증할까요?" }],
  };
  it("?v=2면 review-v2 항목 객체를 돌려준다", async () => {
    const s = setup({ value: items });
    const key = await withKey(s);
    const res = await call(s.handler, "POST", "/reviews?v=2", { body: { draft, skills: [] }, key });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ promptVersion: "review-v2", ...items });
  });
  it("?v=2에서 글자 배열 답은 버린다", async () => {
    const s = setup({ value: { errors: [], suggestions: ["글자"] } });
    const key = await withKey(s);
    expect((await call(s.handler, "POST", "/reviews?v=2", { body: { draft, skills: [] }, key })).status).toBe(502);
  });
  it("?v=2가 없으면 지금처럼 review-v1 글자 배열을 쓴다", async () => {
    const s = setup({ value: { errors: [], suggestions: ["글자"] } });
    const key = await withKey(s);
    const res = await call(s.handler, "POST", "/reviews", { body: { draft, skills: [] }, key });
    expect(res.body).toEqual({ promptVersion: "review-v1", errors: [], suggestions: ["글자"] });
  });
});

describe.each(["revisions", "reviews"])("POST /%s", (route) => {
  const draft = {
    name: "편집",
    purpose: PURPOSE,
    frame: "dev",
    priorities: [],
    stages: [{ key: "a", title: "조사", tasks: ["조사"], skills: [], access: "read" }],
  };
  const messages = [{ who: "u", text: "대화 표식" }];
  const input = { draft, skills: [], ...(route === "revisions" && { messages, autoSkills: true, readOnly: false }) };
  const revision = {
    reply: "모델 표식",
    name: null,
    purpose: null,
    priorities: null,
    stageEdits: [],
    removeKeys: [],
    stageOrder: null,
  };
  const advice = { errors: [], suggestions: ["모델 표식"] };
  it("기본 지침을 사용자 입력으로 전달하고 길이 제한을 검사한다", async () => {
    const s = setup({ value: route === "revisions" ? revision : advice });
    const key = await withKey(s);
    const post = (defaultGuide: unknown) =>
      call(s.handler, "POST", "/" + route, { body: { ...input, defaultGuide }, key });
    for (const value of [false, " ", "가".repeat(12_001)]) expect((await post(value)).status).toBe(400);
    const guide = "가".repeat(12_000);
    expect((await post(guide)).status).toBe(200);
    expect(JSON.parse(s.asks[0]!.user)).toMatchObject({ defaultGuide: guide, draft: { purpose: PURPOSE } });
    expect(s.asks[0]!.system).not.toContain(guide);
    expect(JSON.stringify([s.repo.dump(), logs])).not.toContain(guide);
    expect(s.asks).toHaveLength(1);
  });
  it("인증하고 본문을 검사하며 내용은 저장하거나 기록하지 않는다", async () => {
    const s = setup({ value: route === "revisions" ? revision : advice, limits: { revisionsPerKeyDay: 1 } });
    const key = await withKey(s);
    const post = (body: unknown, k?: string) => call(s.handler, "POST", "/" + route, { body, key: k });
    expect((await post(input)).status).toBe(401);
    for (const bad of [
      { draft: { ...draft, stages: [] } },
      { draft: { ...draft, stages: Array(13).fill(draft.stages[0]) } },
      { skills: Array(201).fill({}) },
      ...(route === "revisions"
        ? [
            { messages: [] },
            { messages: Array(41).fill(messages[0]) },
            { messages: [{ who: "u", text: "x".repeat(2001) }] },
          ]
        : []),
    ])
      expect((await post({ ...input, ...bad }, key)).status).toBe(400);
    expect((await post(input, key)).body).toEqual(
      route === "revisions" ? { promptVersion: "revise-v1", revision } : { promptVersion: "review-v1", ...advice },
    );
    expect((await post(input, key)).status).toBe(429);
    for (const marker of [PURPOSE, "대화 표식", "모델 표식"])
      expect(JSON.stringify([s.repo.dump(), logs])).not.toContain(marker);
  });
  it("깨진 답에 쓴 토큰도 초안 한도에 포함한다", async () => {
    const s = setup({ value: {}, limits: { llmTokensPerDay: 1 } });
    const key = await withKey(s);
    expect((await call(s.handler, "POST", "/" + route, { body: input, key })).status).toBe(502);
    expect((await call(s.handler, "POST", "/drafts", { body: body(), key })).status).toBe(429);
  });
});
