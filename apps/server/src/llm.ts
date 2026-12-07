import type { LibFrame, LibSkill, WorkSize } from "@cubespace/protocol";

export type DraftAsk = { system: string; user: string; schema: Record<string, unknown> };
export type Llm = { ask(a: DraftAsk): Promise<{ value: unknown; tokens: number }> }; // 실패는 LlmError

// SDK 원본 메시지에는 요청 내용이 섞일 수 있어 싣지 않는다
export class LlmError extends Error {
  constructor() {
    super("llm");
  }
}

export type DraftPrompt = {
  version: string;
  ask(purpose: string, size: WorkSize, frames: LibFrame[], skills: LibSkill[]): DraftAsk;
};
