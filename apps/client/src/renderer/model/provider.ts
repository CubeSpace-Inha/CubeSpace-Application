// 단계를 맡는 AI의 화면 이름. 화면 글자에 AI 이름을 쓸 때는 이 함수 하나만 거친다(맡는 AI가 바뀌면 여기만 고친다).
const NAMES: Record<string, string> = { "claude-code": "Claude Code", codex: "Codex" };

export const providerName = (provider: string): string => NAMES[provider] ?? provider;
