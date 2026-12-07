import { expect, test } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { OK } from "../src/renderer/dev/fixtures";

// 가짜 API도 core(apps/core/src/api.ts)와 같은 말로 거절해야 화면 시험이 실제 동작을 본다
test("기존 프리셋의 틀을 검사하고, 검토한 초안에는 맞춤 단계를 허용한다", async () => {
  const s = structuredClone(OK);
  s.usages.push(
    { ...s.usages[0]!, id: "u8", frame: "gone" },
    { ...s.usages[0]!, id: "u9", stages: s.usages[0]!.stages.slice(1) },
  );
  const { api } = createFakeApi(s);
  const d = await api.draftUsage("블로그 만들기", "big");
  expect((await api.reviewUsage({ ...d, frame: "gone" })).errors.length).toBeGreaterThan(0);
  const custom = { ...d, stages: d.stages.slice(1) };
  await expect(api.saveUsage(custom)).rejects.toThrow("현재 초안을 다시 검토해 주세요");
  await expect(api.addCubeSetting(0, { usage: "u8", stage: "all" })).rejects.toThrow("틀을 찾을 수 없어요");
  await expect(api.addCubeSetting(0, { usage: "u9", stage: "all" })).rejects.toThrow("프리셋의 과정이 틀과 달라요");
  const review = await api.reviewUsage(custom);
  expect(review.errors).toEqual([]);
  expect(await api.saveUsage(custom, undefined, review.token)).toBe("u10");
});

test.each(["hidden", "revoked"] as const)("견본 초안은 core처럼 %s 스킬을 싣지 않는다", async (state) => {
  const id = "anthropics-skills-frontend-design";
  const purpose = "React와 TypeScript로 만드는 웹 앱 개발";
  const skills = async (s: typeof OK) =>
    (await createFakeApi(s).api.draftUsage(purpose, "big")).stages.flatMap((x) => x.skills);
  expect(await skills(structuredClone(OK))).toContain(id);
  const s = structuredClone(OK);
  s.skills = s.skills.map((k) => (k.id === id ? { ...k, state } : k));
  expect(await skills(s)).not.toContain(id);
});
