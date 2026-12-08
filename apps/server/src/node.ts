import { createServer, type Server } from "node:http";
import { Readable } from "node:stream";
import type { Ctx } from "./handler";
import { fail } from "./http";

const MAX_BODY = 64 * 1024;

async function readBody(req: Readable, maxBytes: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > maxBytes) return null;
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

export function serve(
  handler: (req: Request, ctx: Ctx) => Promise<Response>,
  o: { port: number; host: string; trustProxy: boolean },
): Server {
  const server = createServer((req, res) => {
    void (async () => {
      let out: Response;
      try {
        const body = await readBody(
          req,
          /^\/(revisions|reviews)(\?|$)/.test(req.url ?? "") ? 4 * 1024 * 1024 : MAX_BODY,
        );
        if (body === null) {
          out = fail(413, "bad");
          // 남은 본문을 다 받지 않고 끊는다
          res.setHeader("connection", "close");
        } else {
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, String(v));
          const hasBody = req.method !== "GET" && req.method !== "HEAD";
          const request = new Request(`http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`, {
            method: req.method,
            headers,
            body: hasBody ? body : undefined,
          });
          // 프록시가 덧붙인 맨 오른쪽 값만 믿는다(왼쪽은 클라이언트가 꾸밀 수 있다)
          const fwd = req.headers["x-forwarded-for"];
          const last = (Array.isArray(fwd) ? fwd.join(",") : (fwd ?? "")).split(",").at(-1)?.trim();
          const ip = o.trustProxy && last ? last : (req.socket.remoteAddress ?? "");
          out = await handler(request, { ip, now: Date.now() });
        }
      } catch {
        out = fail(500, "server");
      }
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(Buffer.from(await out.arrayBuffer()));
    })();
  });
  server.listen(o.port, o.host);
  return server;
}
