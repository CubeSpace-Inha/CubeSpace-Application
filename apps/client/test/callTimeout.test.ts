// @vitest-environment node
import { expect, test } from "vitest";
import { callTimeout } from "../src/main/callTimeout";

test("installSkill만 60초, 나머지는 10초를 기다린다", () => {
  expect(callTimeout("installSkill")).toBe(60_000);
  expect(callTimeout("getSnapshot")).toBe(10_000);
  expect(callTimeout("importLocalSkills")).toBe(10_000);
});
