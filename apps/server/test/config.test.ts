import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS, readConfig } from "../src/config";

const ENV = {
  DATABASE_URL: "postgres://u:db-pass-xyz@h/db",
  ANTHROPIC_API_KEY: "key-value-xyz",
  CLAUDE_MODEL: "model-x",
  IP_SECRET: "ip-secret-xyz",
};

describe("readConfig", () => {
  it("필수 값이 없으면 빠진 이름만 알린다", () => {
    let msg = "";
    try {
      readConfig({ ANTHROPIC_API_KEY: "key-value-xyz", CLAUDE_MODEL: "model-x" });
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toContain("DATABASE_URL");
    expect(msg).toContain("IP_SECRET");
    expect(msg).not.toContain("ANTHROPIC_API_KEY");
    expect(msg).not.toContain("key-value-xyz");
    expect(msg).not.toContain("model-x");
  });

  it("기본값을 채운다", () => {
    expect(readConfig(ENV)).toEqual({
      port: 8787,
      host: "127.0.0.1",
      databaseUrl: ENV.DATABASE_URL,
      anthropicKey: ENV.ANTHROPIC_API_KEY,
      model: "model-x",
      ipSecret: ENV.IP_SECRET,
      trustProxy: false,
      limits: DEFAULT_LIMITS,
    });
  });

  it("한도 · 포트 · 프록시를 덮어쓴다", () => {
    const c = readConfig({
      ...ENV,
      PORT: "9000",
      HOST: "0.0.0.0",
      TRUST_PROXY: "1",
      INSTALLS_PER_IP_DAY: "5",
      DRAFTS_PER_KEY_DAY: "6",
      LLM_TOKENS_PER_DAY: "7",
    });
    expect(c).toMatchObject({ port: 9000, host: "0.0.0.0", trustProxy: true });
    expect(c.limits).toEqual({ installsPerIpDay: 5, draftsPerKeyDay: 6, llmTokensPerDay: 7 });
  });
});
