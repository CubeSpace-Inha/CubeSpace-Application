import { createHash } from "node:crypto";
import type { CloudErrorCode } from "@cubespace/protocol";
import type { Day, Repo } from "./repo";

export const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");
export const keyHash = (key: string): string => sha256(key);
export const dayOf = (now: number): Day => new Date(now).toISOString().slice(0, 10);

export const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// 로그에 오류 종류를 적으려고 응답마다 code를 따로 쥔다(본문을 다시 읽지 않는다)
const codes = new WeakMap<Response, CloudErrorCode>();
export const codeOf = (res: Response): CloudErrorCode | null => codes.get(res) ?? null;

export const fail = (status: number, code: CloudErrorCode): Response => {
  const res = json(status, { code });
  codes.set(res, code);
  return res;
};

export async function installOf(req: Request, repo: Repo): Promise<string | null> {
  const m = /^Bearer (\S+)$/i.exec(req.headers.get("authorization") ?? "");
  return m ? repo.installOf(keyHash(m[1]!)) : null;
}
