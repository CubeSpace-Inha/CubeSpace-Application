import { expect, it } from "vitest";
import { appliedGuideBody, GUIDE_BODY_MAX, guideParts, isGuideCommand, type GuideApply } from "../src";

const sourceBody =
  "# 보고\r\n\r\n- 요약한다.\r\n  - 근거를 단다.\r\n- 후속 조치를 쓴다.\r\n\r\n~~~md\r\n# 코드\r\n\r\n- 원문\r\n~~~\r\n";
const command: GuideApply = {
  kind: "apply",
  sourceId: "5e29b872-e4a1-41fd-8544-d673e26f11ef",
  sourceBody,
  target: { id: "2bb5c099-5836-4a48-a936-85f6a4794c2e", name: "내 지침", body: "기존 지침\r\n" },
  create: false,
  targetPublished: false,
  mode: "append",
  parts: [1, 2],
};

it("제목, 목록 항목과 중첩 내용, 여러 줄 코드 블록을 선택할 수 있고 원문을 복원한다", () => {
  const blocks = guideParts(sourceBody);
  expect(blocks).toHaveLength(4);
  expect(blocks.join("")).toBe(sourceBody);
  expect(blocks[1]).toContain("  - 근거를 단다.");
  expect(blocks[3]).toContain("# 코드\r\n\r\n- 원문");
});

it("추가 문단은 문서 순서대로 이어 붙이고 원본 개행과 기존 본문을 보존한다", () => {
  expect(appliedGuideBody({ ...command, parts: [2, 1] })).toBe(
    "기존 지침\r\n\r\n- 요약한다.\r\n  - 근거를 단다.\r\n- 후속 조치를 쓴다.",
  );
  expect(appliedGuideBody({ ...command, parts: [0, 2] })).toBe("기존 지침\r\n\r\n# 보고\r\n\r\n- 후속 조치를 쓴다.");
  expect(appliedGuideBody({ ...command, mode: "replace", parts: [] })).toBe(sourceBody);
});

it("빈 선택·중복·범위를 벗어나는 선택·한도 초과를 거절하고 새 지침은 비공개 빈 대상만 받는다", () => {
  for (const parts of [[], [-1], [100], [1.5], [1, 1]]) expect(appliedGuideBody({ ...command, parts })).toBeNull();
  expect(appliedGuideBody({ ...command, target: { ...command.target, body: "글".repeat(GUIDE_BODY_MAX) } })).toBeNull();
  const create = { ...command, create: true, target: { ...command.target, body: "" } };
  expect(isGuideCommand(create)).toBe(true);
  expect(isGuideCommand({ ...create, targetPublished: true })).toBe(false);
  expect(isGuideCommand({ ...command, target: { ...command.target, id: command.sourceId } })).toBe(false);
});
