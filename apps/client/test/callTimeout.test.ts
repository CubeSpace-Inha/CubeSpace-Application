// @vitest-environment node
import { expect, test } from "vitest";
import { callTimeout } from "../src/main/callTimeout";

test("프리셋 AI 호출과 계정·스킬 요청에는 각각의 처리 시간을 준다", () => {
  expect(callTimeout("guideLibrary")).toBe(60_000);
  expect(callTimeout("setDefaultGuide")).toBe(60_000);
  expect(callTimeout("installSkill")).toBe(60_000);
  expect(callTimeout("connectAccount")).toBe(75_000);
  expect(callTimeout("disconnectAccount")).toBe(75_000);
  expect(callTimeout("draftUsage")).toBe(210_000);
  expect(callTimeout("reviseUsage")).toBe(210_000);
  expect(callTimeout("reviewUsage")).toBe(210_000);
  expect(callTimeout("listAiModels")).toBe(75_000);
  expect(callTimeout("getSnapshot")).toBe(10_000);
  expect(callTimeout("importLocalSkills")).toBe(10_000);
});
