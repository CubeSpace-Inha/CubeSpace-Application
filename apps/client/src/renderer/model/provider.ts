import { providerOf } from "@cubespace/protocol";

// 단계를 맡는 AI의 화면 이름. 화면 글자에 AI 이름을 쓸 때는 이 파일의 함수만 거친다(맡는 AI가 바뀌면 여기만 고친다).
const NAMES: Record<string, string> = { "claude-code": "Claude Code", codex: "GPT" };

export const providerName = (provider: string): string => NAMES[provider] ?? provider;

// 저장한 과정은 provider를 갖고 있고, 아직 저장하지 않은 초안의 과정은 core가 정하는 규칙(providerOf)으로 같은 이름을 얻는다
export const stageAi = (st: { access: "read" | "write"; provider?: string }): string =>
  providerName(st.provider ?? providerOf(st.access));
