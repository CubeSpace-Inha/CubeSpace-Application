import { readFileSync } from "node:fs";
import type { createHandler } from "../src/handler";

export const NOW = Date.UTC(2026, 11, 7, 12);
export const DAY = 86_400_000;

// 서버가 켤 때 읽는 것과 같은 library 폴더의 파일
export const readLibraryFile = (name: "library.json" | "published.json" | "archive-releases.json"): unknown =>
  JSON.parse(readFileSync(new URL(`../library/${name}`, import.meta.url), "utf8"));

// 글 본문은 그대로 보낸다(JSON이 아닌 본문 시험용). 그 밖은 JSON으로 바꿔 보낸다
export async function call(
  handler: ReturnType<typeof createHandler>,
  method: string,
  path: string,
  o: { body?: unknown; key?: string; ip?: string; now?: number } = {},
): Promise<{ status: number; body: unknown }> {
  const headers = new Headers();
  if (o.key !== undefined) headers.set("authorization", `Bearer ${o.key}`);
  const body = o.body === undefined ? undefined : typeof o.body === "string" ? o.body : JSON.stringify(o.body);
  const res = await handler(new Request(`http://server.test${path}`, { method, headers, body }), {
    ip: o.ip ?? "203.0.113.7",
    now: o.now ?? NOW,
  });
  const text = await res.text();
  return { status: res.status, body: text === "" ? null : (JSON.parse(text) as unknown) };
}
