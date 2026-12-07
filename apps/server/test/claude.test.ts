import { beforeEach, describe, expect, it, vi } from "vitest";

const parse = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { parse };
  },
}));

import { claudeLlm } from "../src/claude";
import { LlmError } from "../src/llm";

const ask = () => claudeLlm({ apiKey: "k", model: "m" }).ask({ system: "s", user: "u", schema: { type: "object" } });
beforeEach(() => parse.mockReset());

describe("claudeLlm", () => {
  it("parsed_output과 토큰 합계를 돌려준다", async () => {
    parse.mockResolvedValue({ parsed_output: { a: 1 }, usage: { input_tokens: 10, output_tokens: 5 } });
    expect(await ask()).toEqual({ value: { a: 1 }, tokens: 15 });
  });

  it("이상한 사용량은 0으로 맞춘다", async () => {
    parse.mockResolvedValue({ parsed_output: 1, usage: { input_tokens: NaN, output_tokens: -4 } });
    expect((await ask()).tokens).toBe(0);
    parse.mockResolvedValue({ parsed_output: 1 });
    expect((await ask()).tokens).toBe(0);
  });

  it("SDK 오류나 빈 결과는 LlmError(llm)이고 원문을 싣지 않는다", async () => {
    parse.mockRejectedValue(new Error("secret-prompt-text"));
    const e1 = await ask().catch((e: unknown) => e);
    expect(e1).toBeInstanceOf(LlmError);
    expect((e1 as Error).message).toBe("llm");
    parse.mockResolvedValue({ parsed_output: null, usage: {} });
    expect(await ask().catch((e: unknown) => e)).toBeInstanceOf(LlmError);
  });
});
