import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DRAFT_V1 } from "../prompts/draftV1";
import { DEFAULT_LIMITS } from "../src/config";
import { createHandler } from "../src/handler";
import { keyHash } from "../src/http";
import { loadLibrary } from "../src/library";
import { memoryRepo } from "../src/repo";
import { call, readLibraryFile } from "./helpers";

describe("POST /guides", () => {
  it("설치 키를 인증하고 입력을 검증한 뒤 소유한 가이드만 저장한다", async () => {
    const repo = memoryRepo();
    const handler = createHandler({
      repo,
      library: loadLibrary(readLibraryFile("library.json")),
      limits: DEFAULT_LIMITS,
      llm: { ask: () => Promise.reject() },
      prompt: DRAFT_V1,
      promptVersions: [DRAFT_V1.version],
      newId: randomUUID,
      newKey: randomUUID,
      ipSecret: "test",
    });
    await repo.addInstall("owner", keyHash("owner-key"), 1);
    await repo.addInstall("reader", keyHash("reader-key"), 1);
    const send = (body: unknown, key?: string) => call(handler, "POST", "/guides", { body, key });
    const guide = { id: randomUUID(), name: "문서 작성", body: "먼저 목차를 적는다." };
    expect((await send({ kind: "list" })).status).toBe(401);
    expect((await send({ kind: "list" }, "unknown-key")).status).toBe(401);
    expect((await send({ kind: "save", guide: { ...guide, id: "invalid" } }, "owner-key")).status).toBe(400);
    expect(await send({ kind: "save", guide }, "owner-key")).toEqual({
      status: 200,
      body: { mine: [{ ...guide, published: false, imports: 0 }], popular: [] },
    });
    expect(await send({ kind: "save", guide }, "reader-key")).toEqual({ status: 404, body: { code: "notFound" } });
    const apply = {
      kind: "apply",
      sourceId: guide.id,
      sourceBody: guide.body,
      target: { id: randomUUID(), name: "내 지침", body: "" },
      targetPublished: false,
      create: true,
      mode: "append",
      parts: [0],
    };
    expect(await send({ ...apply, parts: [1] }, "reader-key")).toEqual({ status: 400, body: { code: "bad" } });
    expect(await send(apply, "reader-key")).toEqual({ status: 409, body: { code: "conflict" } });
    await send({ kind: "publish", id: guide.id, published: true }, "owner-key");
    expect(await send(apply, "reader-key")).toMatchObject({
      status: 200,
      body: { mine: [{ ...apply.target, body: guide.body }], popular: [{ ...guide, imports: 1 }] },
    });
  });
});
