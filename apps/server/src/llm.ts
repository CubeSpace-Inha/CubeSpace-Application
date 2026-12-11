import type { DraftModel, LibFrame, LibSkill, WorkSize } from "@cubespace/protocol";

export type DraftAsk = { system: string; user: string; schema: Record<string, unknown> };
export type Llm = {
  ask(a: DraftAsk, options?: { timeout: number; maxTokens: number }): Promise<{ value: unknown; tokens: number }>;
}; // 실패는 LlmError

// SDK 원본 메시지에는 요청 내용이 섞일 수 있어 싣지 않는다.
// 답은 왔는데 쓸 수 없을 때도 쓴 토큰은 하루 상한에 들어가야 해서 tokens로 넘긴다(모르면 0)
export class LlmError extends Error {
  constructor(readonly tokens = 0) {
    super("llm");
  }
}

export type DraftPrompt = {
  version: string;
  ask(purpose: string, size: WorkSize, frames: LibFrame[], skills: LibSkill[], models?: DraftModel[]): DraftAsk;
};
