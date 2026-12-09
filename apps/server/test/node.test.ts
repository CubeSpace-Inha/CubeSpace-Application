import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { Ctx } from "../src/handler";
import { serve } from "../src/node";

let server: ReturnType<typeof serve> | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

async function start(trustProxy: boolean) {
  const seen: { method: string; path: string; body: string; ip: string }[] = [];
  const s = serve(
    async (req: Request, ctx: Ctx) => {
      seen.push({ method: req.method, path: new URL(req.url).pathname, body: await req.text(), ip: ctx.ip });
      return new Response('{"ok":true}', { status: 201, headers: { "content-type": "application/json" } });
    },
    { port: 0, host: "127.0.0.1", trustProxy },
  );
  server = s;
  await new Promise((r) => s.once("listening", r));
  return { seen, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}` };
}

describe("serve", () => {
  it("메서드 · 길 · 본문을 Request로 넘긴다", async () => {
    const { seen, url } = await start(false);
    const res = await fetch(`${url}/drafts?x=1`, { method: "POST", body: '{"a":1}' });
    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toEqual({ ok: true });
    expect(seen).toEqual([
      { method: "POST", path: "/drafts", body: '{"a":1}', ip: expect.stringMatching(/127\.0\.0\.1/) as string },
    ]);
  });

  it("64 KB를 넘는 본문은 413", async () => {
    const { seen, url } = await start(false);
    const res = await fetch(`${url}/feedback`, { method: "POST", body: "x".repeat(64 * 1024 + 1) });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ code: "bad" });
    expect(seen).toEqual([]);
    const ok = await fetch(`${url}/feedback`, { method: "POST", body: "x".repeat(64 * 1024) });
    expect(ok.status).toBe(201);
  });

  it.each(["guides", "drafts"])("%s 요청은 JSON으로 이스케이프된 지침도 한도 안에서 받는다", async (route) => {
    const { url } = await start(false);
    const res = await fetch(url + "/" + route, {
      method: "POST",
      body: JSON.stringify({ body: "\u0001".repeat(12000) }),
    });
    expect(res.status).toBe(201);
  });

  it("X-Forwarded-For는 trustProxy일 때만 ip가 된다", async () => {
    const h = { "x-forwarded-for": "1.1.1.1, 198.51.100.9" };
    const a = await start(true);
    await fetch(`${a.url}/library`, { headers: h });
    expect(a.seen[0]!.ip).toBe("198.51.100.9");
    await new Promise<void>((r) => server!.close(() => r()));
    const b = await start(false);
    await fetch(`${b.url}/library`, { headers: h });
    expect(b.seen[0]!.ip).toMatch(/127\.0\.0\.1/);
  });
});

it("긴 한글 첨삭 대화를 핸들러에 전달한다", async () => {
  const { url } = await start(false);
  expect((await fetch(url + "/revisions", { method: "POST", body: "한".repeat(80_000) })).status).toBe(201);
});
