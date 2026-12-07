import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { DRAFT_V1 } from "../prompts/draftV1";
import { PROMPT_VERSIONS } from "../prompts/index";
import { claudeLlm } from "./claude";
import { readConfig } from "./config";
import { createHandler } from "./handler";
import { loadLibrary } from "./library";
import libraryJson from "../library/library.json";
import { serve } from "./node";
import { migrate, pgRepo } from "./pgRepo";

// 오류 글에는 DB 주소가 섞일 수 있어 적지 않고, 이유를 가리는 code만 덧붙인다
const codeOf = (e: unknown): string => {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" ? ` (${code})` : "";
};
const startFailed = (e: unknown): string => `[server] 시작하지 못했어요${codeOf(e)}`;

async function main(): Promise<void> {
  let cfg;
  try {
    cfg = readConfig(process.env);
  } catch (e) {
    console.error(`[server] ${(e as Error).message}`);
    process.exit(1);
  }
  // DB가 닿지 않거나 느려도 요청이 끝없이 매달리지 않게 연결 5초 · 문장 10초로 끊는다
  const pool = new pg.Pool({
    connectionString: cfg.databaseUrl,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
  });
  // 놀고 있던 연결이 끊겨도(DB 재시작 등) 프로세스는 계속 돈다. 다음 요청이 새 연결을 연다
  pool.on("error", (e) => console.error(`[server] db 연결 오류${codeOf(e)}`));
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
    promptVersions: PROMPT_VERSIONS,
    newId: randomUUID,
    newKey: () => randomBytes(32).toString("base64url"),
    ipSecret: cfg.ipSecret,
  });
  const server = serve(handler, { port: cfg.port, host: cfg.host, trustProxy: cfg.trustProxy });
  // 켜는 중 포트 오류(EADDRINUSE 등)도 원문 없이 code만 적고 끝낸다
  server.once("error", (e) => {
    console.error(startFailed(e));
    process.exit(1);
  });
  server.once("listening", () => console.log(`[server] 준비됨 ${cfg.host}:${cfg.port}`));
  const stop = () => {
    server.close(() => void pool.end());
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

main().catch((e: unknown) => {
  console.error(startFailed(e));
  process.exit(1);
});
