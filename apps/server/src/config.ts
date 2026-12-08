export type Limits = {
  installsPerIpDay: number;
  draftsPerKeyDay: number;
  revisionsPerKeyDay: number;
  llmTokensPerDay: number;
};

// 스펙 7장의 열린 질문: Sungwo가 정할 때까지의 처음 값
export const DEFAULT_LIMITS: Limits = {
  installsPerIpDay: 20,
  draftsPerKeyDay: 30,
  revisionsPerKeyDay: 100,
  llmTokensPerDay: 2_000_000,
};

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

// 값이 있으면 0 이상의 정수만 받는다. 틀린 이름은 모아 두었다가 한 번에 알린다
function int(env: Record<string, string | undefined>, name: string, fallback: number, bad: string[], max?: number) {
  const v = env[name];
  if (v === undefined || v === "") return fallback;
  const n = /^\d+$/.test(v) ? Number(v) : NaN;
  if (!Number.isSafeInteger(n) || n > (max ?? Number.MAX_SAFE_INTEGER) || (max === 65535 && n < 1)) {
    bad.push(name);
    return fallback;
  }
  return n;
}

export function readConfig(env: Record<string, string | undefined>): Config {
  // 값에는 비밀이 섞여 있으니 오류에는 빠진 이름만 적는다
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length > 0) throw new Error(`환경 변수가 없어요: ${missing.join(", ")}`);
  const bad: string[] = [];
  const cfg: Config = {
    port: int(env, "PORT", 8787, bad, 65535),
    host: env.HOST || "127.0.0.1",
    databaseUrl: env.DATABASE_URL!,
    anthropicKey: env.ANTHROPIC_API_KEY!,
    model: env.CLAUDE_MODEL!,
    ipSecret: env.IP_SECRET!,
    trustProxy: env.TRUST_PROXY === "1",
    limits: {
      installsPerIpDay: int(env, "INSTALLS_PER_IP_DAY", DEFAULT_LIMITS.installsPerIpDay, bad),
      revisionsPerKeyDay: int(env, "REVISIONS_PER_KEY_DAY", DEFAULT_LIMITS.revisionsPerKeyDay, bad),
      draftsPerKeyDay: int(env, "DRAFTS_PER_KEY_DAY", DEFAULT_LIMITS.draftsPerKeyDay, bad),
      llmTokensPerDay: int(env, "LLM_TOKENS_PER_DAY", DEFAULT_LIMITS.llmTokensPerDay, bad),
    },
  };
  if (bad.length > 0) throw new Error(`환경 변수 값이 틀렸어요(0 이상의 정수): ${bad.join(", ")}`);
  return cfg;
}
