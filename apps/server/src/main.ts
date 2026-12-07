import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { DRAFT_V1 } from "../prompts/draftV1";
import { claudeLlm } from "./claude";
import { readConfig } from "./config";
import { createHandler } from "./handler";
import { loadLibrary } from "./library";
import libraryJson from "../library/library.json";
import { serve } from "./node";
import { migrate, pgRepo } from "./pgRepo";

async function main(): Promise<void> {
  let cfg;
  try {
    cfg = readConfig(process.env);
  } catch (e) {
    console.error(`[server] ${(e as Error).message}`);
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: cfg.databaseUrl });
  if (process.argv[2] === "migrate") {
    await migrate(pool);
    await pool.end();
    console.log("[server] 이전 끝");
    return;
  }
  const handler = createHandler({
    repo: pgRepo(pool),
    library: loadLibrary(libraryJson),
    limits: cfg.limits,
    llm: claudeLlm({ apiKey: cfg.anthropicKey, model: cfg.model }),
    prompt: DRAFT_V1,
    newId: randomUUID,
    newKey: () => randomBytes(32).toString("base64url"),
    ipSecret: cfg.ipSecret,
  });
  const server = serve(handler, { port: cfg.port, host: cfg.host, trustProxy: cfg.trustProxy });
  server.once("listening", () => console.log(`[server] 준비됨 ${cfg.host}:${cfg.port}`));
  const stop = () => {
    server.close(() => void pool.end());
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

main().catch((e: unknown) => {
  // 오류 글에는 DB 주소가 섞일 수 있어 적지 않고, 이유를 가리는 code만 덧붙인다
  const code = (e as { code?: unknown } | null)?.code;
  console.error(`[server] 시작하지 못했어요${typeof code === "string" ? ` (${code})` : ""}`);
  process.exit(1);
});
