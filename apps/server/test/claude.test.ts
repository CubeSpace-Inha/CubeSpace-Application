import { beforeEach, describe, expect, it, vi } from "vitest";

const parse = vi.fn();
const made: unknown[] = [];
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: parse };
    constructor(o: unknown) {
      made.push(o);
    }
  },
}));

import { claudeLlm } from "../src/claude";
import { LlmError } from "../src/llm";

const ask = () => claudeLlm({ apiKey: "k", model: "m" }).ask({ system: "s", user: "u", schema: { type: "object" } });
beforeEach(() => parse.mockReset());

describe("claudeLlm", () => {
  it("ANTHROPIC_LOG가 있어도 요청 글이 찍히지 않게 SDK 로그를 끈다", () => {
    claudeLlm({ apiKey: "k", model: "m" });
    expect(made.at(-1)).toMatchObject({ logLevel: "off" });
  });

  it("parsed_output과 토큰 합계를 돌려준다", async () => {
    parse.mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: '{"a":1}' }],
      usage: { input_tokens: 10, output_tokens: 5 },
    });
    expect(await ask()).toEqual({ value: { a: 1 }, tokens: 15 });
  });

  it("이상한 사용량은 0으로 맞춘다", async () => {
    parse.mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "1" }],
      usage: { input_tokens: NaN, output_tokens: -4 },
    });
    expect((await ask()).tokens).toBe(0);
    parse.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: "1" }] });
    expect((await ask()).tokens).toBe(0);
  });

  it("SDK 오류나 빈 결과는 LlmError(llm)이고 원문을 싣지 않는다", async () => {
    parse.mockRejectedValue(new Error("secret-prompt-text"));
    const e1 = await ask().catch((e: unknown) => e);
    expect(e1).toBeInstanceOf(LlmError);
    expect((e1 as Error).message).toBe("llm");
    parse.mockResolvedValue({ content: [], usage: {} });
    expect(await ask().catch((e: unknown) => e)).toBeInstanceOf(LlmError);
  });

  it("빈 결과여도 쓴 토큰은 LlmError.tokens에 싣고, 답이 없으면 0이다", async () => {
    const tokens = () => ask().catch((e: unknown) => (e as LlmError).tokens);
    parse.mockRejectedValue(new Error("x"));
    expect(await tokens()).toBe(0);
    parse.mockResolvedValue({ content: [], usage: { input_tokens: 10, output_tokens: 5 } });
    expect(await tokens()).toBe(15);
    parse.mockResolvedValue({ content: [], usage: { input_tokens: NaN, output_tokens: -4 } });
    expect(await tokens()).toBe(0);
  });
});

it("출력이 잘리면 파싱 전에 읽은 사용량을 보존한다", async () => {
  parse.mockResolvedValue({
    stop_reason: "max_tokens",
    content: [{ type: "text", text: "{" }],
    usage: { input_tokens: 12, output_tokens: 34 },
    parsed_output: {},
  });
  await expect(ask()).rejects.toMatchObject({ tokens: 46 });
});

it("생각 블록 다음에 온 구조화 출력을 읽는다", async () => {
  parse.mockResolvedValue({
    stop_reason: "end_turn",
    content: [{ type: "thinking" }, { type: "text", text: '{"ok":true}' }],
  });
  expect((await ask()).value).toEqual({ ok: true });
});
