import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import { LlmError, type Llm } from "./llm";

// 사용량 숫자가 이상해도 하루 한도 합계가 망가지지 않게 0 이상의 정수로 맞춘다
const count = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

export function claudeLlm(o: { apiKey: string; model: string }): Llm {
  // 타임아웃은 core의 90초 안에 끝나게 80초, 재시도는 하지 않는다.
  // 로그는 끈다: ANTHROPIC_LOG=debug면 SDK가 요청 본문(용도 글)을 찍는다
  const client = new Anthropic({ apiKey: o.apiKey, timeout: 80_000, maxRetries: 0, logLevel: "off" });
  return {
    async ask(a, { timeout, maxTokens } = { timeout: 80_000, maxTokens: 4096 }) {
      let tokens = 0;
      try {
        const message = await client.messages.create(
          {
            model: o.model,
            max_tokens: maxTokens,
            system: a.system,
            messages: [{ role: "user", content: a.user }],
            output_config: { format: jsonSchemaOutputFormat(a.schema as Parameters<typeof jsonSchemaOutputFormat>[0]) },
          },
          { timeout },
        );
        tokens = count(message.usage?.input_tokens) + count(message.usage?.output_tokens);
        const block = message.content.find((item) => item.type === "text");
        if (message.stop_reason !== "end_turn" || block?.type !== "text") throw new LlmError(tokens);
        return { value: JSON.parse(block.text) as unknown, tokens };
      } catch {
        // SDK 오류 글에는 요청 내용이 섞일 수 있어 종류와 쓴 토큰만 넘긴다
        throw new LlmError(tokens);
      }
    },
  };
}
