import { readFileSync } from "node:fs";
import type { createHandler } from "../src/handler";

export const NOW = Date.UTC(2026, 11, 7, 12);
export const DAY = 86_400_000;

// 서버가 켤 때 읽는 것과 같은 library 폴더의 파일
export const readLibraryFile = (name: "library.json" | "published.json" | "archive-releases.json"): unknown =>
  JSON.parse(readFileSync(new URL(`../library/${name}`, import.meta.url), "utf8"));

// '언제 쓰나' 한 줄의 형식: 줄바꿈 없음, 1~50자, 한글 포함, 받침 뒤 공백 + "때"로 끝나고 "때"는 끝 한 번만
export function checkWhen(s: string): boolean {
  return (
    !/[\r\n]/.test(s) &&
    s.length >= 1 &&
    s.length <= 50 &&
    /[가-힣]/.test(s) &&
    /[가-힣] 때$/.test(s) &&
    s.split("때").length === 2
  );
}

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
