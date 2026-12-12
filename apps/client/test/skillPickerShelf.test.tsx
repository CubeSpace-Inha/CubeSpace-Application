import "./dialogSetup";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Skill } from "@cubespace/protocol";
import { afterEach, beforeEach, expect, it } from "vitest";
import { SkillPicker } from "../src/renderer/screens/presets/SkillPicker";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const skill = (i: number, category = "기획·조사"): Skill => ({
  id: `s${i}`,
  name: `skill-${i}`,
  desc: "",
  title: `스킬 ${i}`,
  category,
  source: "list",
  url: null,
  installed: true,
  access: "read",
  license: null,
  version: 1,
});

const picker = (skills: Skill[]) => (
  <SkillPicker
    reactions={{ favorites: new Set(), toggle: () => {}, counts: null }}
    destination={null}
    readOnlyStage={false}
    skills={skills}
    askInstall={false}
    blocked={[]}
    onBlock={async () => {}}
    onInstall={async () => {}}
    onApply={async () => {}}
    onDismiss={() => {}}
  />
);
const names = (root: HTMLElement) => [...root.querySelectorAll(".skillResultTitle")].map((b) => b.textContent);
const shelf = (title: string) => screen.getByRole("region", { name: title });

it("용도마다 5개만 보이고 나머지는 더보기로 펼친다", () => {
  render(picker([1, 2, 3, 4, 5, 6, 7].map((i) => skill(i))));
  expect(names(shelf("기획·조사"))).toEqual(["skill-1", "skill-2", "skill-3", "skill-4", "skill-5"]);
  fireEvent.click(within(shelf("기획·조사")).getByRole("button", { name: "더보기 2개" }));
  expect(names(shelf("기획·조사"))).toHaveLength(7);
  fireEvent.click(within(shelf("기획·조사")).getByRole("button", { name: "접기" }));
  expect(names(shelf("기획·조사"))).toHaveLength(5);
});

it("5개 이하인 용도에는 더보기가 없다", () => {
  render(picker([1, 2, 3, 4, 5].map((i) => skill(i))));
  expect(within(shelf("기획·조사")).queryByRole("button", { name: /더보기/ })).toBeNull();
});

it("고정한 스킬은 맨 위 고정 목록에 모이고 다시 열어도 남는다", () => {
  const skills = [1, 2, 3, 4, 5, 6, 7].map((i) => skill(i));
  render(picker(skills));
  fireEvent.click(screen.getByRole("button", { name: "더보기 2개" }));
  fireEvent.click(screen.getByRole("button", { name: "skill-7 목록 고정" }));
  expect(names(shelf("고정한 스킬"))).toEqual(["skill-7"]);
  expect(names(shelf("기획·조사"))).not.toContain("skill-7");
  cleanup();
  render(picker(skills));
  expect(names(shelf("고정한 스킬"))).toEqual(["skill-7"]);
  fireEvent.click(within(shelf("고정한 스킬")).getByRole("button", { name: "skill-7 목록 고정" }));
  expect(screen.queryByRole("region", { name: "고정한 스킬" })).toBeNull();
});
