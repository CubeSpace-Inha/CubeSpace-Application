export type Limits = { installsPerIpDay: number; draftsPerKeyDay: number; llmTokensPerDay: number };

// 스펙 7장의 열린 질문: Sungwo가 정할 때까지의 처음 값
export const DEFAULT_LIMITS: Limits = { installsPerIpDay: 20, draftsPerKeyDay: 30, llmTokensPerDay: 2_000_000 };
