import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { MARKS, SkillCategoryIcon } from "../src/renderer/screens/presets/SkillCategoryIcon";

const load = (url: string) => JSON.parse(readFileSync(new URL(url, import.meta.url), "utf8"));
const read = (url: string) => load(url) as { category: string }[];
const pathOf = (category: string) =>
  render(<SkillCategoryIcon category={category} />)
    .container.querySelector("path")!
    .getAttribute("d");

it("공개 스킬의 모든 분류에 아이콘이 있다", () => {
  const all = [
    ...read("../../server/library/archive-releases.json"),
    ...read("../../core/src/skills/list.json"),
    ...(load("../../server/library/library.json").skills as { category: string }[]),
  ];
  const missing = [...new Set(all.map((s) => s.category))].filter((c) => !Object.hasOwn(MARKS, c));
  expect(missing).toEqual([]);
});

it("분류 32개의 그림이 모두 다르다", () => {
  const paths = Object.values(MARKS).map((m) => m.path);
  expect(paths).toHaveLength(32);
  expect(new Set(paths).size).toBe(32);
});

it("모르는 분류는 폴더, 빈 분류는 전체 그림", () => {
  expect(pathOf("없는 분류")).toBe("M2.5 5h6l2 2h7v9h-15z");
  expect(pathOf("")).toBe("M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z");
  expect(pathOf("데이터베이스·SQL")).toBe(MARKS["데이터베이스·SQL"]!.path);
});
