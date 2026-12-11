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

const FEATURES = ["회의 내용을 요약해요", "공지문 초안을 써요"];
const STRENGTHS = ["빠르게 정리해요"];
const LIMITS = ["녹음 파일은 읽지 못해요"];
const full = () => skill({ features: FEATURES, strengths: STRENGTHS, limitations: LIMITS });

it("목록 스킬 상세는 하는 일을 리드로, when을 이럴 때 써요 아래에 보이고 판정문을 숨긴다", () => {
  show(skill());
  expect(screen.getByText("회의 내용을 요약해 공지문으로 바꿔 줘요")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "하는 일" })).toBeNull();
  expect(screen.getByRole("heading", { name: "이럴 때 써요" })).toBeTruthy();
  expect(screen.getByText("회의를 마치고 공지를 쓸 때")).toBeTruthy();
  expect(screen.queryByText(DESC)).toBeNull();
});

it("when이 없으면 이럴 때 써요 칸이 없다", () => {
  show(skill({ when: undefined }));
  expect(screen.queryByRole("heading", { name: "이럴 때 써요" })).toBeNull();
});

it("세 칸이 있으면 제목과 각 줄이 목록 항목으로 보인다", () => {
  show(full());
  for (const name of ["할 수 있는 일", "좋은 점", "알아둘 점"]) {
    expect(screen.getByRole("heading", { name })).toBeTruthy();
  }
  const items = screen.getAllByRole("listitem").map((li) => li.textContent);
  expect(items).toEqual([...FEATURES, ...STRENGTHS, ...LIMITS]);
});

it("strengths만 없으면 좋은 점 제목이 없고 나머지 둘은 있다", () => {
  show(skill({ features: FEATURES, limitations: LIMITS }));
  expect(screen.queryByRole("heading", { name: "좋은 점" })).toBeNull();
  expect(screen.getByRole("heading", { name: "할 수 있는 일" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "알아둘 점" })).toBeTruthy();
});

it("내 PC 스킬은 세 제목이 없고 desc가 보인다", () => {
  show(skill({ source: "pc", purpose: undefined, when: undefined, title: "내 스킬" }));
  for (const name of ["할 수 있는 일", "좋은 점", "알아둘 점"]) {
    expect(screen.queryByRole("heading", { name })).toBeNull();
  }
  expect(screen.getByText(DESC)).toBeTruthy();
});

it("파일 접근 · 설치 상태 · 라이선스 칩이 보이고 접이 요소가 없다", () => {
  const { container } = show(skill({ license: "MIT" }));
  expect(screen.getByText("파일 접근: 읽기만 가능")).toBeTruthy();
  expect(screen.getByText("설치 상태: 설치됨").getAttribute("data-installed")).toBe("true");
  expect(screen.getByText("라이선스: MIT")).toBeTruthy();
  expect(screen.queryByText("상세 설명과 출처")).toBeNull();
  expect(container.ownerDocument.querySelector("details")).toBeNull();
});

const VALIDATE =
  "https://github.com/anthropics/knowledge-work-plugins/tree/8f8779a1681ea2f8dc697a6b3063d5e3e7f7460c/data/skills/validate-data";

it("목록 스킬은 어느 저장소든 원문 보기 링크가 SKILL.md를 가리킨다", () => {
  show(skill({ url: VALIDATE }));
  const link = screen.getByRole("link", { name: /원문 보기/ });
  expect(link.getAttribute("href")).toBe(VALIDATE.replace("/tree/", "/blob/") + "/SKILL.md");
});

it("주소가 없는 목록 스킬에는 원문 보기 링크가 없다", () => {
  show(skill({ url: null }));
  expect(screen.queryByRole("link", { name: /원문 보기/ })).toBeNull();
});
