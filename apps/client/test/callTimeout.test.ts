// @vitest-environment node
import { expect, test } from "vitest";
import { callTimeout } from "../src/main/callTimeout";

test("installSkill은 60초, 계정 둘은 75초, 나머지는 10초를 기다린다", () => {
  expect(callTimeout("installSkill")).toBe(60_000);
  expect(callTimeout("connectAccount")).toBe(75_000);
  expect(callTimeout("disconnectAccount")).toBe(75_000);
  expect(callTimeout("draftUsage")).toBe(120_000);
  expect(callTimeout("getSnapshot")).toBe(10_000);
  expect(callTimeout("importLocalSkills")).toBe(10_000);
});
