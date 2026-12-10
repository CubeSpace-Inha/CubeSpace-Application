import { readFileSync } from "node:fs";
import type { LibSkill } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { checkWhen, readLibraryFile } from "./helpers";

const read = (url: string) => JSON.parse(readFileSync(new URL(url, import.meta.url), "utf8")) as unknown;

it("대표 205개 모두 when이 있다", () => {
  const { skills } = read("../../../docs/skill-archive-selection.json") as { skills: { id: string; when?: string }[] };
  expect(skills).toHaveLength(205);
  for (const s of skills) expect(checkWhen(s.when ?? ""), s.id).toBe(true);
  // 앱 기본 스킬 · 서버 번들 스킬과 겹치는 id는 같은 when을 쓴다
  const others = [
    ...(read("../../core/src/skills/list.json") as LibSkill[]),
    ...(readLibraryFile("archive-releases.json") as LibSkill[]),
  ];
  let overlap = 0;
  for (const o of others) {
    const s = skills.find((x) => x.id === o.id);
    if (!s) continue;
    overlap++;
    expect(s.when, o.id).toEqual(o.when);
  }
  // 겹치는 수가 몰래 바뀌면 문서(스펙 · 계획)의 11개도 같이 고친다
  expect(overlap).toBe(11);
});
