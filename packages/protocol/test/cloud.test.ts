import { describe, expect, it } from "vitest";
import { checkFeedback, type FeedbackKind } from "../src/cloud";
import type { AiRun } from "../src/snapshot";

const ai = (o: Partial<AiRun> = {}): AiRun => ({
  phase: "done",
  task: "일",
  step: 6,
  usage: "u1",
  stage: "all",
  name: "프리셋",
  frame: "dev",
  frameVersion: 1,
  stages: [],
  at: 0,
  flow: [],
  workDir: "/work",
  read: [
    { id: "s1", version: 1 },
    { id: "s2", version: 3 },
  ],
  ...o,
});

describe("checkFeedback", () => {
  it("맞는 평가는 null", () => {
    expect(checkFeedback(ai(), [{ skill: "s1", kind: "good" }])).toBeNull();
    expect(checkFeedback(ai({ phase: "fail" }), [{ skill: "s1", kind: "conflict", with: "s2" }])).toBeNull();
  });
  it("끝나지 않은 작업 · 작업 없음", () => {
    const why = "끝난 작업에만 평가를 보낼 수 있어요";
    expect(checkFeedback(ai({ phase: "run" }), [{ skill: "s1", kind: "good" }])).toBe(why);
    expect(checkFeedback(undefined, [{ skill: "s1", kind: "good" }])).toBe(why);
  });
  it("이미 보낸 작업", () => {
    expect(checkFeedback(ai({ rated: true }), [{ skill: "s1", kind: "good" }])).toBe("이미 평가를 보냈어요");
  });
  it("빈 목록과 너무 긴 목록", () => {
    expect(checkFeedback(ai(), [])).toBe("평가할 스킬을 골라 주세요");
    const many = Array.from({ length: 21 }, () => ({ skill: "s1", kind: "good" as const }));
    expect(checkFeedback(ai(), many)).toBe("평가할 스킬을 골라 주세요");
  });
  it("잘못된 항목", () => {
    const bad = "평가가 잘못됐어요";
    expect(checkFeedback(ai(), [{ skill: "zz", kind: "good" }])).toBe(bad);
    expect(
      checkFeedback(ai(), [
        { skill: "s1", kind: "good" },
        { skill: "s1", kind: "bad" },
      ]),
    ).toBe(bad);
    expect(checkFeedback(ai(), [{ skill: "s1", kind: "conflict" }])).toBe(bad);
    expect(checkFeedback(ai(), [{ skill: "s1", kind: "conflict", with: "s1" }])).toBe(bad);
    expect(checkFeedback(ai(), [{ skill: "s1", kind: "conflict", with: "zz" }])).toBe(bad);
    expect(checkFeedback(ai(), [{ skill: "s1", kind: "good", with: "s2" }])).toBe(bad);
    expect(checkFeedback(ai(), [{ skill: "s1", kind: "weird" as FeedbackKind }])).toBe(bad);
  });
});
