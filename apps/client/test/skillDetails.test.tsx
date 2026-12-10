import "./dialogSetup";
import { cleanup, render, screen } from "@testing-library/react";
import type { Skill } from "@cubespace/protocol";
import { afterEach, expect, it } from "vitest";
import { SkillDetails } from "../src/renderer/screens/presets/SkillDetails";

afterEach(cleanup);

const DESC = "자동 검사에서 위험 신호가 없었어요";
const skill = (over: Partial<Skill> = {}): Skill => ({
  id: "s1",
  name: "회의록 정리",
  desc: DESC,
  purpose: "회의 내용을 요약해 공지문으로 바꿔 줘요",
  when: "회의를 마치고 공지를 쓸 때",
  source: "list",
  url: null,
  installed: true,
  access: "read",
  license: null,
  version: 1,
  ...over,
});
const show = (s: Skill) => render(<SkillDetails skill={s} onDismiss={() => {}} />);

it("목록 스킬 상세는 하는 일과 언제 쓰나를 보이고 판정문을 숨긴다", () => {
  show(skill());
  expect(screen.getByRole("heading", { name: "하는 일" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "언제 쓰나" })).toBeTruthy();
  expect(screen.getByText("회의를 마치고 공지를 쓸 때")).toBeTruthy();
  expect(screen.queryByText(DESC)).toBeNull();
});

it("when이 없으면 언제 쓰나 칸이 없다", () => {
  show(skill({ when: undefined }));
  expect(screen.getByRole("heading", { name: "하는 일" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "언제 쓰나" })).toBeNull();
});

it("내 PC 스킬은 desc를 보인다", () => {
  show(skill({ source: "pc", purpose: undefined, when: undefined, title: "내 스킬" }));
  expect(screen.getByText(DESC)).toBeTruthy();
});
