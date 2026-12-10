import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DraftReq, DraftRes, FeedbackReq } from "@cubespace/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cloudUrl,
  CloudFail,
  createCloud,
  INSTALL_FILE,
  LIBRARY_EVERY_MS,
  OUTBOX_FILE,
  OUTBOX_MAX,
} from "../src/cloud";
import { createPresetAssistant } from "../src/presetAssistant";
import { DEFAULT_LIBRARY } from "../src/library";
import { createStore } from "../src/store";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-cloud-"));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

const URL0 = "https://cloud.test";
const REQ: DraftReq = { purpose: "강의 듣기", size: "small", log: true, consent: false };
const RES: DraftRes = {
  planId: "plan-1",
  promptVersion: "v1",
  libraryVersion: "lib-1",
  draft: { name: "강의", purpose: "강의 듣기", frame: "quick", priorities: [], flags: [], stages: [] },
};
const LIB = { version: "lib-2" };
const fb = (id: string): FeedbackReq => ({
  id,
  frame: "dev",
  frameVersion: 1,
  items: [{ skill: "s1", kind: "good", version: 1 }],
});

type Route = "installs" | "library" | "drafts" | "revisions" | "reviews" | "feedback" | "skill-likes";
// delay 동안 signal이 끊기면 거기서 실패한다(실제 fetch처럼)
type Reply = { status: number; body?: unknown; text?: string; delay?: number; gate?: Promise<void> } | "fail";
type Call = {
  route: string;
  method: string;
  auth: string | null;
  body: unknown;
  redirect: RequestInit["redirect"];
  signal: boolean;
};

const wait = (ms: number, signal: AbortSignal | null | undefined) =>
  new Promise<void>((ok, no) => {
    if (signal?.aborted) return no(signal.reason);
    const t = setTimeout(ok, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), no(signal.reason)), { once: true });
  });

// 길마다 replies를 앞에서부터 쓰고, 다 쓰면 정상 답을 준다(키는 받을 때마다 새것)
function setup(
  o: {
    url?: string | null;
    noDir?: boolean;
    replies?: Partial<Record<Route, Reply[]>>;
    ms?: { draft: number; call: number };
  } = {},
) {
  const store = createStore();
  const calls: Call[] = [];
  const urls: string[] = [];
  const offers: unknown[] = [];
  const lines: string[] = [];
  let keys = 0;
  const normal = (route: Route): Reply =>
    route === "installs"
      ? { status: 201, body: { key: `install-key-${++keys}` } }
      : route === "library"
        ? { status: 200, body: LIB }
        : route === "drafts"
          ? { status: 200, body: RES }
          : { status: 204 };
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    expect(new URL(String(input)).origin).toBe(URL0);
    const route = new URL(String(input)).pathname.slice(1) as Route;
    urls.push(String(input));
    calls.push({
      route,
      method: init?.method ?? "GET",
      auth: new Headers(init?.headers).get("authorization"),
      body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
      redirect: init?.redirect,
      signal: init?.signal instanceof AbortSignal,
    });
    const r = o.replies?.[route]?.shift() ?? normal(route);
    if (r === "fail") throw new TypeError("fetch failed");
    if (r.delay) await wait(r.delay, init?.signal);
    if (r.gate) await r.gate;
    const body = r.text ?? (r.body === undefined ? null : JSON.stringify(r.body));
    return new Response(body, { status: r.status });
  }) as typeof globalThis.fetch;
  const cloud = createCloud({
    url: o.url === undefined ? URL0 : o.url,
    dataDir: o.noDir ? undefined : dir,
    store,
    library: { current: () => DEFAULT_LIBRARY, offer: (raw) => (offers.push(raw), true) },
    fetch,
    log: (m) => lines.push(m),
    ms: o.ms,
  });
  return { cloud, store, calls, urls, offers, lines };
}

const soon = () => Date.now() + 1000;
const why = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => (e instanceof CloudFail ? e.why : `던짐 ${String(e)}`),
  );
const readJson = (name: string) => JSON.parse(readFileSync(join(dir, name), "utf8")) as unknown;
const writeJson = (name: string, v: unknown) => writeFileSync(join(dir, name), JSON.stringify(v));
const routes = (calls: Call[]) => calls.map((c) => c.route);
const sentIds = (calls: Call[]) => calls.filter((c) => c.route === "feedback").map((c) => (c.body as FeedbackReq).id);

describe("cloudUrl", () => {
  it.each([
    ["https://api.x/", "https://api.x"],
    ["https://api.x/v1/", "https://api.x/v1"],
    ["http://127.0.0.1:8787", "http://127.0.0.1:8787"],
    ["http://localhost:8787/", "http://localhost:8787"],
    ["http://[::1]:8787", "http://[::1]:8787"],
    ["http://example.com", null],
    ["https://u:p@x", null],
    ["https://x/?a=1", null],
    ["https://x/?", null],
    ["https://x/#a", null],
    ["ftp://x", null],
    ["주소 아님", null],
    ["", null],
    [undefined, null],
  ])("%s → %s", (raw, want) => {
    expect(cloudUrl(raw)).toBe(want);
  });
});

describe("꺼짐", () => {
  it.each([
    ["주소가 없으면", { url: null }],
    ["저장 폴더가 없으면", { noDir: true }],
  ])("%s 꺼짐이다: 요청이 없고 snapshot.cloud.on이 false", async (_name, o) => {
    const { cloud, store, calls } = setup(o);
    cloud.start();
    await cloud.syncLibrary();
    expect(await cloud.syncSkillLikes([])).toBeNull();
    cloud.feedback(fb("f1"));
    await cloud.flush();
    expect(await why(cloud.draft(REQ, soon()))).toBe("off");
    cloud.setShare(true);
    cloud.stop();
    expect(cloud.on).toBe(false);
    expect(cloud.share()).toBe(false);
    expect(store.get().cloud).toEqual({ on: false, share: false });
    expect(calls).toEqual([]);
    cloud.setShare(false);
    expect(existsSync(join(dir, INSTALL_FILE))).toBe(false);
    expect(existsSync(join(dir, OUTBOX_FILE))).toBe(false);
  });

  it("꺼진 동안 끈 동의는 같은 주소로 다시 켜도 꺼져 있고 키는 남는다", () => {
    writeJson(INSTALL_FILE, { url: URL0, key: "old-key", share: true });
    expect(setup().cloud.share()).toBe(true);
    const off = setup({ url: null });
    off.cloud.setShare(true); // 꺼진 cloud는 동의를 켜지 않는다
    expect(readJson(INSTALL_FILE)).toEqual({ url: URL0, key: "old-key", share: true });
    off.cloud.setShare(false);
    expect(off.store.get().cloud).toEqual({ on: false, share: false });
    expect(readJson(INSTALL_FILE)).toEqual({ url: URL0, key: "old-key", share: false });
    expect(setup().cloud.share()).toBe(false);
  });
});

describe("설치 키", () => {
  it("첫 실행에서 로그인 없이 등록하고 재시작하면 같은 키를 사용한다", async () => {
    const first = setup();
    first.cloud.start();
    try {
      await vi.waitFor(() => expect(readJson(INSTALL_FILE)).toMatchObject({ key: "install-key-1" }));
      expect(routes(first.calls).filter((r) => r === "installs")).toHaveLength(1);
      expect(routes(first.calls)).not.toContain("drafts");
      expect(JSON.stringify(first.store.get().cloud)).not.toContain("install-key");
      expect(first.lines.join(" ")).not.toContain("install-key");
    } finally {
      first.cloud.stop();
    }
    const again = setup();
    again.cloud.start();
    try {
      await again.cloud.draft(REQ, soon());
      expect(routes(again.calls)).not.toContain("installs");
      expect(again.calls.find((c) => c.route === "drafts")?.auth).toBe("Bearer install-key-1");
    } finally {
      again.cloud.stop();
    }
  });

  it("디스크를 다시 쓸 수 있으면 같은 키를 저장하고 재발급하지 않는다", async () => {
    vi.useFakeTimers();
    const blocked = join(dir, INSTALL_FILE + ".tmp");
    mkdirSync(blocked);
    const { cloud, calls } = setup();
    cloud.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(existsSync(join(dir, INSTALL_FILE))).toBe(false);
    rmSync(blocked, { recursive: true });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(readJson(INSTALL_FILE)).toMatchObject({ key: "install-key-1" });
    expect(routes(calls).filter((r) => r === "installs")).toHaveLength(1);
    cloud.stop();
  });

  it("첫 실행이 오프라인이면 자동 재시도하고 stop 뒤에는 요청하지 않는다", async () => {
    vi.useFakeTimers();
    const { cloud, calls, offers } = setup({ replies: { installs: ["fail"] } });
    cloud.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(offers).toEqual([LIB]);
    expect(routes(calls).filter((r) => r === "installs")).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(readJson(INSTALL_FILE)).toMatchObject({ key: "install-key-1" });
    cloud.stop();
    writeJson(INSTALL_FILE, { url: URL0, key: null, share: false });
    const stopped = setup({ replies: { installs: ["fail"] } });
    stopped.cloud.start();
    await vi.advanceTimersByTimeAsync(0);
    stopped.cloud.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(routes(stopped.calls).filter((r) => r === "installs")).toHaveLength(1);
  });

  it("설치 발급 한도면 당일 기능 요청도 재발급을 반복하지 않는다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T23:50:00Z"));
    const { cloud, calls } = setup({ replies: { installs: [{ status: 429 }] } });
    cloud.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(await why(cloud.draft(REQ, soon()))).toBe("limit");
    const restarted = setup();
    expect(await why(restarted.cloud.draft(REQ, soon()))).toBe("limit");
    expect(restarted.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(routes(calls).filter((r) => r === "installs")).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(8 * 60_000 + 1);
    expect(readJson(INSTALL_FILE)).toMatchObject({ key: "install-key-1" });
    cloud.stop();
  });

  it("첫 초안 때 키를 받아 저장하고 다음 요청에 Bearer로 붙인다", async () => {
    const { cloud, store, calls } = setup();
    expect(store.get().cloud).toEqual({ on: true, share: false });
    expect(await cloud.draft(REQ, soon())).toEqual(RES);
    expect(calls).toEqual([
      { route: "installs", method: "POST", auth: null, body: undefined, redirect: "error", signal: true },
      { route: "drafts", method: "POST", auth: "Bearer install-key-1", body: REQ, redirect: "error", signal: true },
    ]);
    expect(readJson(INSTALL_FILE)).toEqual({ url: URL0, key: "install-key-1", share: false });
    if (process.platform !== "win32") expect(statSync(join(dir, INSTALL_FILE)).mode & 0o777).toBe(0o600);

    // 다시 켜도 저장된 키를 쓴다
    const again = setup();
    await again.cloud.draft(REQ, soon());
    expect(again.calls.map((c) => [c.route, c.auth])).toEqual([["drafts", "Bearer install-key-1"]]);
  });

  it("첫 실행과 초안·평가가 함께 와도 키 요청은 하나다", async () => {
    const { cloud, calls } = setup();
    cloud.start();
    cloud.feedback(fb("f1"));
    await Promise.all([cloud.draft(REQ, soon()), cloud.draft(REQ, soon()), cloud.flush()]);
    expect(routes(calls).filter((r) => r === "installs")).toHaveLength(1);
    expect(
      calls.filter((c) => ["drafts", "feedback"].includes(c.route)).every((c) => c.auth === "Bearer install-key-1"),
    ).toBe(true);
    cloud.stop();
  });

  it("초안 요청 본문은 purpose · size · log · consent 네 칸뿐이다", async () => {
    const { cloud, calls } = setup();
    const extra = { ...REQ, name: "더 실으면 안 됨", key: "x" } as DraftReq;
    await cloud.draft(extra, soon());
    const body = calls.find((c) => c.route === "drafts")!.body as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["consent", "log", "purpose", "size"]);
    expect(body).toEqual(REQ);
  });

  it("models는 목록이 있을 때만 요청 본문에 싣는다", async () => {
    const { cloud, calls } = setup();
    const models = [{ model: "gpt-fast", efforts: ["low", "medium"] }];
    await cloud.draft({ ...REQ, customStages: true, models }, soon());
    await cloud.draft({ ...REQ, customStages: true, models: [] }, soon());
    const bodies = calls.filter((c) => c.route === "drafts").map((c) => c.body as Record<string, unknown>);
    expect(bodies[0]).toMatchObject({ models });
    expect(bodies[1]).not.toHaveProperty("models");
  });

  it("저장된 키가 401이면 새 키로 한 번만 다시 한다", async () => {
    writeJson(INSTALL_FILE, { url: URL0, key: "old-key", share: true });
    const { cloud, calls } = setup({ replies: { drafts: [{ status: 401, body: { code: "auth" } }] } });
    expect(await cloud.draft(REQ, soon())).toEqual(RES);
    expect(calls.map((c) => [c.route, c.auth])).toEqual([
      ["drafts", "Bearer old-key"],
      ["installs", null],
      ["drafts", "Bearer install-key-1"],
    ]);
    // 키만 바뀌고 동의는 그대로다
    expect(readJson(INSTALL_FILE)).toEqual({ url: URL0, key: "install-key-1", share: true });
  });

  it("두 번째도 401이면 down으로 끝나고 키 요청은 두 번뿐이다", async () => {
    const auth = { status: 401, body: { code: "auth" } };
    const { cloud, calls } = setup({ replies: { drafts: [auth, auth] } });
    expect(await why(cloud.draft(REQ, soon()))).toBe("down");
    expect(routes(calls)).toEqual(["installs", "drafts", "installs", "drafts"]);
  });

  it("키 받기가 429면 limit이고 초안을 보내지 않는다", async () => {
    const { cloud, calls } = setup({ replies: { installs: [{ status: 429, body: { code: "limit" } }] } });
    expect(await why(cloud.draft(REQ, soon()))).toBe("limit");
    expect(routes(calls)).toEqual(["installs"]);
    expect(readJson(INSTALL_FILE)).toMatchObject({ key: null, limitedUntil: expect.any(Number) });
  });

  it("주소가 바뀌면 키를 버리고 동의를 끈다", async () => {
    writeJson(INSTALL_FILE, { url: "https://old.test", key: "old-key", share: true });
    const { cloud, store, calls } = setup();
    expect(cloud.share()).toBe(false);
    expect(store.get().cloud).toEqual({ on: true, share: false });
    await cloud.draft(REQ, soon());
    expect(calls.map((c) => [c.route, c.auth])).toEqual([
      ["installs", null],
      ["drafts", "Bearer install-key-1"],
    ]);
    expect(readJson(INSTALL_FILE)).toEqual({ url: URL0, key: "install-key-1", share: false });
  });

  it("setShare는 install.json과 snapshot.cloud.share를 맞춘다", () => {
    const { cloud, store } = setup();
    cloud.setShare(true);
    expect(cloud.share()).toBe(true);
    expect(store.get().cloud).toEqual({ on: true, share: true });
    expect(readJson(INSTALL_FILE)).toEqual({ url: URL0, key: null, share: true });
    // 다시 켜도 동의가 남는다
    expect(setup().store.get().cloud).toEqual({ on: true, share: true });
    cloud.setShare(false);
    expect(store.get().cloud).toEqual({ on: true, share: false });
    expect(readJson(INSTALL_FILE)).toEqual({ url: URL0, key: null, share: false });
  });
});

describe("라이브러리", () => {
  it("라이브러리는 Authorization 없이 받고 리디렉션을 따라가지 않는다", async () => {
    writeJson(INSTALL_FILE, { url: URL0, key: "old-key", share: false });
    const { cloud, calls, offers } = setup();
    await cloud.syncLibrary();
    expect(calls).toEqual([
      { route: "library", method: "GET", auth: null, body: undefined, redirect: "error", signal: true },
    ]);
    expect(offers).toEqual([LIB]);
  });

  it.each([
    ["오류 상태", { status: 500, body: { code: "server" } }],
    ["JSON이 아닌 본문", { status: 200, text: "<html>" }],
    ["연결 실패", "fail" as const],
  ])("%s면 라이브러리를 넘기지 않고 던지지 않는다", async (_name, reply) => {
    const { cloud, offers } = setup({ replies: { library: [reply] } });
    await expect(cloud.syncLibrary()).resolves.toBeUndefined();
    expect(offers).toEqual([]);
  });

  it("until이 있으면 그때까지만 기다린다", async () => {
    const { cloud, offers } = setup({ replies: { library: [{ status: 200, body: LIB, delay: 1000 }] } });
    const t0 = Date.now();
    await cloud.syncLibrary(t0 + 50);
    expect(Date.now() - t0).toBeLessThan(500);
    expect(offers).toEqual([]);
  });
});

describe("초안 실패", () => {
  it.each([
    ["429는 limit", { status: 429, body: { code: "limit" } }, "limit"],
    ["500은 down", { status: 500, body: { code: "server" } }, "down"],
    ["502는 down", { status: 502, body: { code: "llm" } }, "down"],
    ["400은 bad", { status: 400, body: { code: "bad" } }, "bad"],
    ["404는 bad", { status: 404, body: { code: "notFound" } }, "bad"],
    ["모양이 틀리면 bad", { status: 200, body: { planId: "p", draft: {} } }, "bad"],
    ["draft가 없으면 bad", { status: 200, body: { ...RES, draft: null } }, "bad"],
    ["JSON이 아니면 bad", { status: 200, text: "<html>" }, "bad"],
    ["연결 실패는 down", "fail" as const, "down"],
    ["시간이 넘으면 down", { status: 200, body: RES, delay: 1000 }, "down"],
  ])("초안 %s", async (_name, reply, want) => {
    writeJson(INSTALL_FILE, { url: URL0, key: "old-key", share: false });
    const { cloud } = setup({ replies: { drafts: [reply] } });
    const t0 = Date.now();
    expect(await why(cloud.draft(REQ, t0 + 50))).toBe(want);
    expect(Date.now() - t0).toBeLessThan(500);
  });

  it("남은 시간이 없으면 보내지 않고 down", async () => {
    const { cloud, calls } = setup();
    expect(await why(cloud.draft(REQ, Date.now() - 1))).toBe("down");
    expect(calls).toEqual([]);
  });

  it("키 받기와 401 뒤 다시 보내기까지 합쳐도 until을 넘기지 않는다", async () => {
    const { cloud, calls } = setup({
      replies: {
        installs: [
          { status: 201, body: { key: "k1" }, delay: 30 },
          { status: 201, body: { key: "k2" }, delay: 30 },
        ],
        drafts: [
          { status: 401, body: { code: "auth" } },
          { status: 200, body: RES, delay: 1000 },
        ],
      },
    });
    const t0 = Date.now();
    expect(await why(cloud.draft(REQ, t0 + 80))).toBe("down");
    const took = Date.now() - t0;
    expect(took).toBeGreaterThanOrEqual(70);
    expect(took).toBeLessThan(400);
    expect(routes(calls)).toEqual(["installs", "drafts", "installs", "drafts"]);
  });

  it("평가가 먼저 시작한 키 받기를 함께 기다려도 초안은 자기 until에 끝난다", async () => {
    const { cloud, calls } = setup({ replies: { installs: [{ status: 201, body: { key: "k1" }, delay: 300 }] } });
    cloud.feedback(fb("f1"));
    const t0 = Date.now();
    expect(await why(cloud.draft(REQ, t0 + 50))).toBe("down");
    expect(Date.now() - t0).toBeLessThan(250);
    // 평가는 그 키 받기를 끝까지 기다려 보낸다
    await cloud.flush();
    expect(routes(calls)).toEqual(["installs", "feedback"]);
  });

  it("until이 멀어도 초안은 ms.draft까지만 기다린다", async () => {
    writeJson(INSTALL_FILE, { url: URL0, key: "old-key", share: false });
    const { cloud } = setup({
      ms: { draft: 50, call: 1000 },
      replies: { drafts: [{ status: 200, body: RES, delay: 1000 }] },
    });
    const t0 = Date.now();
    expect(await why(cloud.draft(REQ, t0 + 60_000))).toBe("down");
    expect(Date.now() - t0).toBeLessThan(500);
  });
});

describe("평가 outbox", () => {
  it("주소가 바뀌면 옛 outbox를 버린다", async () => {
    writeJson(OUTBOX_FILE, { url: "https://old.test", items: [fb("old")] });
    const { cloud, calls } = setup();
    cloud.start();
    cloud.stop();
    await cloud.flush();
    expect(sentIds(calls)).toEqual([]);
    expect(readJson(OUTBOX_FILE)).toEqual({ url: URL0, items: [] });
  });

  it("평가는 outbox에 남았다가 다음 flush에 같은 id로 다시 간다", async () => {
    const a = setup({ replies: { feedback: [{ status: 503, body: { code: "server" } }] } });
    a.cloud.feedback(fb("f1"));
    a.cloud.feedback(fb("f2"));
    await a.cloud.flush();
    // 앞에서 멈추고 뒤는 보내지 않는다
    expect(sentIds(a.calls)).toEqual(["f1"]);
    expect(readJson(OUTBOX_FILE)).toEqual({ url: URL0, items: [fb("f1"), fb("f2")] });
    if (process.platform !== "win32") expect(statSync(join(dir, OUTBOX_FILE)).mode & 0o777).toBe(0o600);

    // 다시 켜도 남아 있다가 같은 id로 간다
    const b = setup();
    await b.cloud.flush();
    expect(sentIds(b.calls)).toEqual(["f1", "f2"]);
    expect(b.calls.find((c) => c.route === "feedback")!.body).toEqual(fb("f1"));
    expect(b.calls.filter((c) => c.route === "feedback").every((c) => c.auth === "Bearer install-key-1")).toBe(true);
    expect(readJson(OUTBOX_FILE)).toEqual({ url: URL0, items: [] });
  });

  it("400 · 404면 버리고 다음 것을 보낸다 · 204면 지운다", async () => {
    const { cloud, calls } = setup({
      replies: {
        feedback: [
          { status: 400, body: { code: "bad" } },
          { status: 404, body: { code: "notFound" } },
        ],
      },
    });
    cloud.feedback(fb("f1"));
    cloud.feedback(fb("f2"));
    cloud.feedback(fb("f3"));
    await cloud.flush();
    expect(sentIds(calls)).toEqual(["f1", "f2", "f3"]);
    expect(readJson(OUTBOX_FILE)).toEqual({ url: URL0, items: [] });
  });

  it.each([
    ["429", { status: 429, body: { code: "limit" } }],
    ["연결 실패", "fail" as const],
  ])("%s면 남긴다", async (_name, reply) => {
    const { cloud } = setup({ replies: { feedback: [reply] } });
    cloud.feedback(fb("f1"));
    await cloud.flush();
    expect(readJson(OUTBOX_FILE)).toEqual({ url: URL0, items: [fb("f1")] });
  });

  it("평가가 401이면 새 키로 한 번 다시 하고, 다시 401이면 남긴다", async () => {
    writeJson(INSTALL_FILE, { url: URL0, key: "old-key", share: false });
    const auth = { status: 401, body: { code: "auth" } };
    const { cloud, calls } = setup({ replies: { feedback: [auth, auth] } });
    cloud.feedback(fb("f1"));
    await cloud.flush();
    expect(calls.map((c) => [c.route, c.auth])).toEqual([
      ["feedback", "Bearer old-key"],
      ["installs", null],
      ["feedback", "Bearer install-key-1"],
    ]);
    expect(readJson(OUTBOX_FILE)).toEqual({ url: URL0, items: [fb("f1")] });
    await cloud.flush();
    expect(sentIds(calls)).toEqual(["f1", "f1", "f1"]);
    expect(readJson(OUTBOX_FILE)).toEqual({ url: URL0, items: [] });
  });

  it(`${OUTBOX_MAX}개를 넘으면 오래된 것부터 버린다`, async () => {
    const down = Array.from({ length: OUTBOX_MAX + 1 }, (): Reply => "fail");
    const { cloud } = setup({ replies: { feedback: down } });
    for (let i = 0; i <= OUTBOX_MAX; i++) cloud.feedback(fb(`f${i}`));
    await cloud.flush();
    const items = (readJson(OUTBOX_FILE) as { items: FeedbackReq[] }).items;
    expect(items).toHaveLength(OUTBOX_MAX);
    expect(items[0]!.id).toBe("f1");
    expect(items.at(-1)!.id).toBe(`f${OUTBOX_MAX}`);
  });
});

describe("시작과 실패", () => {
  it("주소가 바뀌어도 만들 때는 파일을 그대로 두고 start에서 비운다(물러나는 core가 덮지 않게)", async () => {
    writeJson(INSTALL_FILE, { url: "https://old.test", key: "old-key", share: true });
    writeJson(OUTBOX_FILE, { url: "https://old.test", items: [fb("old")] });
    const files = () => [INSTALL_FILE, OUTBOX_FILE].map((n) => readFileSync(join(dir, n), "utf8"));
    const before = files();
    const { cloud, store } = setup();
    expect(cloud.share()).toBe(false);
    expect(store.get().cloud).toEqual({ on: true, share: false });
    expect(files()).toEqual(before);
    store.change((s) => {
      s.defaultGuide = { id: "fdf773be-77f7-48d3-92da-11ecf1d7f6ea", name: "내 지침", body: "이전 서버 전용" };
    });
    cloud.start();
    expect(store.get().defaultGuide).toBeUndefined();
    cloud.stop();
    await cloud.flush();
    expect(readJson(INSTALL_FILE)).toEqual({ url: URL0, key: null, share: false });
    expect(readJson(OUTBOX_FILE)).toEqual({ url: URL0, items: [] });
  });

  it("서버가 한 번도 닿지 않아도 start · syncLibrary · flush가 던지지 않는다", async () => {
    const fail = Array.from({ length: 10 }, (): Reply => "fail");
    const { cloud, offers } = setup({ replies: { installs: fail, library: fail, feedback: fail } });
    cloud.feedback(fb("f1"));
    cloud.start();
    await expect(cloud.syncLibrary()).resolves.toBeUndefined();
    await expect(cloud.flush()).resolves.toBeUndefined();
    expect(await why(cloud.draft(REQ, soon()))).toBe("down");
    cloud.stop();
    expect(offers).toEqual([]);
    expect(readJson(OUTBOX_FILE)).toEqual({ url: URL0, items: [fb("f1")] });
  });

  it("start는 바로 한 번 받고 보낸 뒤 LIBRARY_EVERY_MS마다 되풀이하고, stop하면 멈춘다", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { cloud, calls } = setup({ replies: { feedback: ["fail"] } });
    cloud.feedback(fb("f1"));
    await cloud.flush();
    cloud.start();
    await cloud.flush();
    expect(routes(calls).filter((r) => r === "library")).toHaveLength(1);
    expect(sentIds(calls)).toEqual(["f1", "f1"]);
    vi.advanceTimersByTime(LIBRARY_EVERY_MS);
    await cloud.flush();
    expect(routes(calls).filter((r) => r === "library")).toHaveLength(2);
    cloud.stop();
    vi.advanceTimersByTime(LIBRARY_EVERY_MS * 2);
    expect(routes(calls).filter((r) => r === "library")).toHaveLength(2);
  });

  it("키 · 주소가 snapshot과 로그에 없다", async () => {
    writeJson(INSTALL_FILE, { url: URL0, key: "old-key", share: false });
    const { cloud, store, lines } = setup({
      replies: {
        drafts: [{ status: 401, body: { code: "auth" } }],
        feedback: [{ status: 503 }, "fail"],
        library: [{ status: 200, text: "<html>" }],
      },
    });
    await cloud.draft(REQ, soon());
    cloud.feedback(fb("f1"));
    await cloud.flush();
    await cloud.flush();
    await cloud.syncLibrary();
    cloud.setShare(true);
    const seen = JSON.stringify(store.get()) + "\n" + lines.join("\n");
    for (const secret of ["old-key", "install-key-1", "cloud.test", REQ.purpose]) expect(seen).not.toContain(secret);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines)
      expect(l).toMatch(/^\[core\] 클라우드 (installs|library|drafts|feedback) (\d{3}|down|bad|limit)$/);
  });
});

describe("클라우드 스킬 좋아요", () => {
  const id = DEFAULT_LIBRARY.skills[0]!.id;
  it("설치 인증으로 공개 선택만 동기화하고 이전 선택 응답까지 기다린다", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { cloud, calls } = setup({
      replies: {
        "skill-likes": [
          { status: 200, body: { [id]: 3, "pc-private": 7 }, gate },
          { status: 200, body: {} },
        ],
      },
    });
    const first = cloud.syncSkillLikes([id, id, "pc-private", "unregistered"]);
    const skipped = cloud.syncSkillLikes([id]);
    const second = cloud.syncSkillLikes([]);
    await vi.waitFor(() => expect(routes(calls)).toContain("skill-likes"), { interval: 1 });
    expect(routes(calls)).toEqual(["installs", "skill-likes"]);
    release();
    expect(await first).toEqual({ [id]: 3 });
    expect(await skipped).toBeNull();
    expect(await second).toEqual({});
    expect(
      calls.filter((c) => c.route === "skill-likes").map(({ method, auth, body }) => [method, auth, body]),
    ).toEqual([
      ["POST", "Bearer install-key-1", [id]],
      ["POST", "Bearer install-key-1", []],
    ]);
  });

  it("연결 실패와 잘못된 집계는 null이고 다음 요청은 전체 선택을 다시 보낸다", async () => {
    const { cloud, calls } = setup({
      replies: {
        "skill-likes": [
          "fail",
          { status: 200, body: { [id]: -1 } },
          { status: 401 },
          { status: 200, body: { [id]: 1 } },
        ],
      },
    });
    expect(await cloud.syncSkillLikes([id])).toBeNull();
    expect(await cloud.syncSkillLikes([id])).toBeNull();
    expect(await cloud.syncSkillLikes([id])).toEqual({ [id]: 1 });
    expect(routes(calls)).toEqual(["installs", "skill-likes", "skill-likes", "skill-likes", "installs", "skill-likes"]);
    expect(calls.at(-1)).toMatchObject({ auth: "Bearer install-key-2", body: [id] });
  });
});

it("사용자 정의 과정이 가능한 앱은 초안 요청에 이를 표시한다", async () => {
  const { cloud, calls } = setup();
  await cloud.draft({ ...REQ, customStages: true }, soon());
  expect(calls.at(-1)?.body).toEqual({ ...REQ, customStages: true });
});

it("초안 HTTP 요청에 기본 지침을 전달한다", async () => {
  const { cloud, calls } = setup();
  await cloud.draft({ ...REQ, defaultGuide: "# 기본 지침" }, soon());
  expect(calls.at(-1)?.body).toEqual({ ...REQ, defaultGuide: "# 기본 지침" });
});

it.each([502, 429, 404, 503])("검토가 %s이면 키를 갱신한 뒤 까닭을 알린다", async (status) => {
  const { cloud, calls } = setup({ replies: { reviews: [{ status: 401 }, { status }] } });
  await expect(cloud.review({ draft: RES.draft, skills: [] }, Date.now() + 1000)).rejects.toThrow(
    status === 502 ? /끝내지/ : status === 429 ? /한도/ : /연결할 수/,
  );
  expect(calls.map((x) => x.route)).toEqual(["installs", "reviews", "installs", "reviews"]);
});

it("검토는 ?v=2로 부르고 옛 글자 배열 답도 답이 필요함으로 받는다", async () => {
  const { cloud, urls } = setup({
    replies: {
      reviews: [
        { status: 200, body: { promptVersion: "v", errors: ["a"], suggestions: [{ text: "b", kind: "apply" }] } },
      ],
    },
  });
  const r = await cloud.review({ draft: RES.draft, skills: [] }, Date.now() + 1000);
  expect(urls.at(-1)).toContain("/reviews?v=2");
  expect(r.errors).toEqual([{ text: "a", kind: "ask" }]);
  expect(r.suggestions).toEqual([{ text: "b", kind: "apply" }]);
});

it("초안 · 대화 · 검토는 설정한 서버로만 보내고 작업 설정은 전송하지 않는다", async () => {
  const { cloud, calls } = setup({
    replies: {
      revisions: [
        {
          status: 200,
          body: {
            promptVersion: "revise-v1",
            revision: {
              reply: "확인",
              name: null,
              purpose: null,
              priorities: null,
              stageEdits: [],
              removeKeys: [],
              stageOrder: null,
            },
          },
        },
      ],
      reviews: [{ status: 200, body: { promptVersion: "review-v1", errors: [], suggestions: [] } }],
    },
  });
  const response = await cloud.draft(REQ, soon());
  const draft = {
    ...response.draft,
    stages: [{ key: "a", title: "준비", access: "read" as const, tasks: ["확인"], skills: [] }],
    runSettings: { workDir: "private-path", model: "private-model" },
  };
  const assistant = createPresetAssistant(cloud);
  await assistant.revise(draft, [{ who: "u", text: "확인해 줘" }], []);
  await assistant.review(draft, []);
  expect(routes(calls)).toEqual(["installs", "drafts", "revisions", "reviews"]);
  expect(JSON.stringify(calls)).not.toContain("private-");
});
