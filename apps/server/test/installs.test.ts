import { parseLibrary, type InstallRes } from "@cubespace/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LIMITS, type Limits } from "../src/config";
import { createHandler } from "../src/handler";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { dayOf, installOf, keyHash } from "../src/http";
import { loadLibrary } from "../src/library";
import { DRAFT_V1 } from "../prompts/draftV1";
import { memoryRepo, type Repo } from "../src/repo";
import { call, checkWhen, DAY, NOW, readLibraryFile } from "./helpers";

// 헤더 값은 Latin-1만 실을 수 있어 "비밀키" 대신 ASCII로 쓴다
const SECRET_KEY = "secret-key-must-not-be-logged";

let logs: string[];
beforeEach(() => {
  logs = [];
  const keep = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
  vi.spyOn(console, "log").mockImplementation(keep);
  vi.spyOn(console, "error").mockImplementation(keep);
  vi.spyOn(console, "warn").mockImplementation(keep);
});
afterEach(() => vi.restoreAllMocks());

const library = loadLibrary(readLibraryFile("library.json"));

function setup(o: { repo?: Partial<Repo>; limits?: Partial<Limits>; library?: typeof library } = {}) {
  const repo = memoryRepo();
  let ids = 0;
  let keys = 0;
  const handler = createHandler({
    repo: { ...repo, ...o.repo },
    library: o.library ?? library,
    limits: { ...DEFAULT_LIMITS, ...o.limits },
    llm: { ask: () => Promise.reject(new Error("unused")) },
    prompt: DRAFT_V1,
    promptVersions: [DRAFT_V1.version],
    newId: () => `install-${++ids}`,
    newKey: () => `test-key-${++keys}`,
    ipSecret: "test-ip-secret",
  });
  return { repo, handler };
}

describe("POST /installs", () => {
  it("POST /installs는 키를 주고 서버는 해시만 저장한다", async () => {
    const { repo, handler } = setup();
    const r = await call(handler, "POST", "/installs", { ip: "198.51.100.23" });
    expect(r).toEqual({ status: 201, body: { key: "test-key-1" } });
    const { key } = r.body as InstallRes;
    const dump = JSON.stringify(repo.dump());
    expect(dump).not.toContain(key);
    expect(dump).toContain(keyHash(key));
    expect(dump).not.toContain("198.51.100.23");
    expect(await repo.installOf(keyHash(key))).toBe("install-1");
    expect(
      await repo.count(
        "2026-12-07",
        "installIp",
        createHmac("sha256", "test-ip-secret").update("2026-12-07:198.51.100.23").digest("hex"),
      ),
    ).toEqual({
      n: 1,
      tokens: 0,
    });
  });

  it("IP당 하루 한도를 넘으면 429, 다음 날은 다시 된다", async () => {
    const { handler } = setup({ limits: { installsPerIpDay: 2 } });
    const post = (ip: string, now = NOW) => call(handler, "POST", "/installs", { ip, now });
    expect((await post("198.51.100.1")).status).toBe(201);
    expect((await post("198.51.100.1")).status).toBe(201);
    expect(await post("198.51.100.1")).toEqual({ status: 429, body: { code: "limit" } });
    expect((await post("198.51.100.2")).status).toBe(201);
    expect((await post("198.51.100.1", NOW + DAY)).status).toBe(201);
    expect(logs).toContain("[server] POST installs 429 limit");
  });
});

describe("GET /library", () => {
  it("GET /library는 키 없이 200이고 version이 실린다", async () => {
    const { handler } = setup();
    const res = await handler(new Request("http://server.test/library"), { ip: "198.51.100.1", now: NOW });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");
    const body: unknown = await res.json();
    const want = { version: library.version, frames: library.frames, skills: library.skills };
    expect(body).toEqual(want);
    expect(parseLibrary(body)).toEqual(want);
    expect(logs).toEqual(["[server] GET library 200 -"]);
  });

  it("GET /library 응답의 앱 스킬 184개에는 purpose · when이 있다", async () => {
    // 실제 서버처럼 library.json에 archive-releases.json을 얹은 라이브러리로 연다
    const full = loadLibrary({
      ...(readLibraryFile("library.json") as object),
      skills: [
        ...(readLibraryFile("library.json") as { skills: unknown[] }).skills,
        ...(readLibraryFile("archive-releases.json") as unknown[]),
      ],
    });
    const { handler } = setup({ library: full });
    const { body } = await call(handler, "GET", "/library");
    const skills = (body as { skills: { id: string; purpose?: string; when?: string }[] }).skills;
    const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")) as { id: string }[];
    const ids = [...read("../../core/src/skills/list.json"), ...read("../library/archive-releases.json")].map(
      (s) => s.id,
    );
    expect(ids).toHaveLength(184);
    for (const id of ids) {
      const s = skills.find((x) => x.id === id);
      expect(s?.purpose, id).toBeTruthy();
      expect(checkWhen(s?.when ?? ""), id).toBe(true);
    }
  });
});

describe("길과 오류", () => {
  it("없는 길 404, JSON이 아닌 본문 400", async () => {
    const { handler } = setup();
    expect(await call(handler, "GET", "/비밀-경로")).toEqual({ status: 404, body: { code: "notFound" } });
    const log = logs.join("\n");
    expect(log).not.toContain("비밀-경로");
    expect(log).not.toContain(encodeURI("/비밀-경로"));
    expect(logs).toEqual(["[server] GET notFound 404 notFound"]);
    // 아는 길이라도 메서드가 다르면 없는 길이다
    expect((await call(handler, "GET", "/installs")).status).toBe(404);
    expect((await call(handler, "DELETE", "/library")).status).toBe(404);
    expect(await call(handler, "POST", "/installs", { body: "{not json" })).toEqual({
      status: 400,
      body: { code: "bad" },
    });
    expect(logs.at(-1)).toBe("[server] POST installs 400 bad");
  });

  it("처리 중 던지면 500이고 로그에 본문 · Authorization이 없다", async () => {
    const { handler } = setup({ repo: { addInstall: () => Promise.reject(new Error("비밀-표시 저장 실패")) } });
    const r = await call(handler, "POST", "/installs", { body: { note: "비밀-표시" }, key: SECRET_KEY });
    expect(r).toEqual({ status: 500, body: { code: "server" } });
    const log = logs.join("\n");
    expect(log).not.toContain("비밀-표시");
    expect(log).not.toContain(SECRET_KEY);
    expect(logs).toEqual(["[server] POST installs 500 server"]);
  });
});

describe("http 도우미", () => {
  it("installOf는 Bearer 키로 설치를 찾고, 없거나 모르면 null", async () => {
    const repo = memoryRepo();
    await repo.addInstall("install-9", keyHash("k9"), NOW);
    const req = (auth?: string) =>
      new Request("http://server.test/drafts", { method: "POST", headers: auth ? { authorization: auth } : {} });
    expect(await installOf(req("Bearer k9"), repo)).toBe("install-9");
    expect(await installOf(req(), repo)).toBeNull();
    expect(await installOf(req("Bearer nope"), repo)).toBeNull();
    expect(await installOf(req("Basic k9"), repo)).toBeNull();
    expect(await installOf(req("Bearer "), repo)).toBeNull();
  });

  it("keyHash는 SHA-256 16진수, dayOf는 UTC 날짜다", () => {
    expect(keyHash("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(dayOf(Date.UTC(2026, 11, 7, 23, 59, 59, 999))).toBe("2026-12-07");
    expect(dayOf(Date.UTC(2026, 11, 8))).toBe("2026-12-08");
  });
});
