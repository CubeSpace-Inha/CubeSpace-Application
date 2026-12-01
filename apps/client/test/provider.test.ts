import { expect, it } from "vitest";
import { providerName } from "../src/renderer/model/provider";

it("맡는 AI의 화면 이름을 돌려주고 모르는 값은 그대로 둔다", () => {
  expect(providerName("claude-code")).toBe("Claude Code");
  expect(providerName("codex")).toBe("Codex");
  expect(providerName("other-ai")).toBe("other-ai");
});
