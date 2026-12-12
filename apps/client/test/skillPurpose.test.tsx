import "./dialogSetup";
import { cleanup, render, screen } from "@testing-library/react";
import type { Skill } from "@cubespace/protocol";
import { afterEach, expect, it } from "vitest";
import { skillPurpose } from "../src/renderer/model/skills";
import { SkillArchiveRow } from "../src/renderer/screens/presets/SkillArchiveRow";
import { SkillDetails } from "../src/renderer/screens/presets/SkillDetails";

afterEach(cleanup);

// 목록 스킬의 desc는 내부 보안 판정문이라 사용자에게 보이지 않는다
const DESC = "자동 검사에서 위험 신호가 없었어요";
const skill = (over: Partial<Skill> = {}): Skill => ({
  id: "s1",
  name: "회의록 정리",
  desc: DESC,
  source: "list",
  url: null,
  installed: true,
  access: "read",
  license: null,
  version: 1,
  ...over,
});

it("skillPurpose: purpose, title 순이고 목록 스킬은 desc로 넘어가지 않는다", () => {
  expect(skillPurpose(skill({ purpose: "용도", title: "제목" }))).toBe("용도");
  expect(skillPurpose(skill({ title: "제목" }))).toBe("제목");
  expect(skillPurpose(skill())).toBeUndefined();
});

it("skillPurpose: 내 PC 스킬은 desc로 넘어간다", () => {
  expect(skillPurpose(skill({ source: "pc" }))).toBe(DESC);
});

it("용도와 제목이 없는 목록 스킬은 카드와 상세에서 판정문 대신 안내를 보인다", () => {
  render(
    <SkillArchiveRow
      skill={skill()}
      linked={false}
      sameName={false}
      blocked={false}
      onBlock={() => {}}
      selected={false}
      likeCount={0}
      favorite={false}
      onFavorite={() => {}}
      selectionDisabled={false}
      onSelect={() => {}}
      pinned={false}
      onPin={() => {}}
    />,
  );
  expect(screen.queryByText(DESC)).toBeNull();
  expect(screen.getByText("등록된 용도 설명이 없어요.")).toBeTruthy();
  cleanup();
  render(<SkillDetails skill={skill()} onDismiss={() => {}} />);
  expect(screen.queryByText(DESC)).toBeNull();
  expect(screen.getByText("등록된 설명이 없어요.")).toBeTruthy();
});
