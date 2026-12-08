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

  it("정수가 아닌 포트 · 한도는 그 이름만 알리고 던진다", () => {
    const msgOf = (over: Record<string, string>) => {
      try {
        readConfig({ ...ENV, ...over });
      } catch (e) {
        return (e as Error).message;
      }
      return "";
    };
    for (const bad of ["2.5", "-1", "abc"]) {
      const m = msgOf({ INSTALLS_PER_IP_DAY: bad });
      expect(m).toContain("INSTALLS_PER_IP_DAY");
      expect(m).not.toContain(bad);
    }
    expect(msgOf({ PORT: "abc" })).toContain("PORT");
    expect(msgOf({ PORT: "0" })).toContain("PORT");
    expect(msgOf({ PORT: "65536" })).toContain("PORT");
    expect(msgOf({ DRAFTS_PER_KEY_DAY: "-1" })).toContain("DRAFTS_PER_KEY_DAY");
    expect(msgOf({ LLM_TOKENS_PER_DAY: "1e3x" })).toContain("LLM_TOKENS_PER_DAY");
    expect(msgOf({ LLM_TOKENS_PER_DAY: "0" })).toBe("");
  });

  it("한도 · 포트 · 프록시를 덮어쓴다", () => {
    const c = readConfig({
      ...ENV,
      PORT: "9000",
      HOST: "0.0.0.0",
      TRUST_PROXY: "1",
      INSTALLS_PER_IP_DAY: "5",
      DRAFTS_PER_KEY_DAY: "6",
      REVISIONS_PER_KEY_DAY: "8",
      LLM_TOKENS_PER_DAY: "7",
    });
    expect(c).toMatchObject({ port: 9000, host: "0.0.0.0", trustProxy: true });
    expect(c.limits).toEqual({ installsPerIpDay: 5, draftsPerKeyDay: 6, revisionsPerKeyDay: 8, llmTokensPerDay: 7 });
  });
});
