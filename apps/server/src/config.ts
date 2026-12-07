export type Limits = { installsPerIpDay: number; draftsPerKeyDay: number; llmTokensPerDay: number };

// 스펙 7장의 열린 질문: Sungwo가 정할 때까지의 처음 값
export const DEFAULT_LIMITS: Limits = { installsPerIpDay: 20, draftsPerKeyDay: 30, llmTokensPerDay: 2_000_000 };

export type Config = {
  port: number;
  host: string;
  databaseUrl: string;
  anthropicKey: string;
  model: string;
  ipSecret: string;
  trustProxy: boolean;
  limits: Limits;
};

const REQUIRED = ["DATABASE_URL", "ANTHROPIC_API_KEY", "CLAUDE_MODEL", "IP_SECRET"] as const;

const num = (v: string | undefined, fallback: number): number => {
  const n = v === undefined || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export function readConfig(env: Record<string, string | undefined>): Config {
  // 값에는 비밀이 섞여 있으니 오류에는 빠진 이름만 적는다
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length > 0) throw new Error(`환경 변수가 없어요: ${missing.join(", ")}`);
  return {
    port: num(env.PORT, 8787),
    host: env.HOST || "127.0.0.1",
    databaseUrl: env.DATABASE_URL!,
    anthropicKey: env.ANTHROPIC_API_KEY!,
    model: env.CLAUDE_MODEL!,
    ipSecret: env.IP_SECRET!,
    trustProxy: env.TRUST_PROXY === "1",
    limits: {
      installsPerIpDay: num(env.INSTALLS_PER_IP_DAY, DEFAULT_LIMITS.installsPerIpDay),
      draftsPerKeyDay: num(env.DRAFTS_PER_KEY_DAY, DEFAULT_LIMITS.draftsPerKeyDay),
      llmTokensPerDay: num(env.LLM_TOKENS_PER_DAY, DEFAULT_LIMITS.llmTokensPerDay),
    },
  };
}
