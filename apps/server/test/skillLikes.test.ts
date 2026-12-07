import type { InstallRes } from "@cubespace/protocol";
import { describe, expect, it } from "vitest";
import { DRAFT_V1 } from "../prompts/draftV1";
import { DEFAULT_LIMITS } from "../src/config";
import { createHandler } from "../src/handler";
import { loadLibrary } from "../src/library";
import { memoryRepo } from "../src/repo";
import { call, readLibraryFile } from "./helpers";

function setup() {
  const library = loadLibrary(readLibraryFile("library.json"));
  const visible = library.skills[0]!.id;
  const hidden = library.skills[1]!;
  const revoked = library.skills[2]!;
  hidden.state = "hidden";
  revoked.state = "revoked";
  let next = 0;
  const handler = createHandler({
    repo: memoryRepo(),
    library,
    limits: DEFAULT_LIMITS,
    llm: { ask: () => Promise.reject() },
    prompt: DRAFT_V1,
    promptVersions: [DRAFT_V1.version],
    newId: () => String(++next),
    newKey: () => `test-key-${++next}`,
    ipSecret: "test",
  });
  const install = async () => {
    const result = await call(handler, "POST", "/installs");
    expect(result.status).toBe(201);
    return (result.body as InstallRes).key;
  };
  const send = (body: unknown, key?: string) => call(handler, "POST", "/skill-likes", { body, key });
  return { visible, hidden: hidden.id, revoked: revoked.id, install, send };
}

describe("POST /skill-likes", () => {
  it("설치 키를 확인하고 공개 목록에 있는 ID만 합계에 넣는다", async () => {
    const { visible, hidden, revoked, install, send } = setup();
    const key = await install();
    expect((await send([visible])).status).toBe(401);
    expect((await send([visible], "unknown")).status).toBe(401);
    expect(await send([visible, visible, hidden, revoked, "pc-local", "unknown"], key)).toEqual({
      status: 200,
      body: { [visible]: 1 },
    });
    expect((await send(null, key)).status).toBe(400);
    expect((await send([3], key)).status).toBe(400);
    const otherKey = await install();
    expect(await send([visible], otherKey)).toEqual({ status: 200, body: { [visible]: 2 } });
    expect(await send([visible], key)).toEqual({ status: 200, body: { [visible]: 2 } });
    expect(await send([], key)).toEqual({ status: 200, body: { [visible]: 1 } });
    expect(await send([], otherKey)).toEqual({ status: 200, body: {} });
  });
});
