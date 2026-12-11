import { readFileSync } from "node:fs";
import type { LibSkill } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { checkWhen, readLibraryFile } from "./helpers";

const read = (url: string) => JSON.parse(readFileSync(new URL(url, import.meta.url), "utf8")) as unknown;

// 공개 보고의 "비운 자리": 대체 후보가 없어 선정표에서 뺀 수
const EMPTY_SLOTS = 12;

it("대표 선정표 모두 when이 있다", () => {
  const { skills } = read("../../../docs/skill-archive-selection.json") as { skills: { id: string; when?: string }[] };
  expect(skills).toHaveLength(205 - EMPTY_SLOTS);
  for (const s of skills) expect(checkWhen(s.when ?? ""), s.id).toBe(true);
  // 앱 기본 스킬 · 서버 번들 스킬과 겹치는 id는 같은 when을 쓴다
  const others = [
    ...(read("../../core/src/skills/list.json") as LibSkill[]),
    ...(readLibraryFile("archive-releases.json") as LibSkill[]),
  ];
  for (const o of others) {
    const s = skills.find((x) => x.id === o.id);
    if (!s) continue;
    expect(s.when, o.id).toEqual(o.when);
  }
  // 공개된 스킬은 모두 선정표에 있다
  const ids = new Set(skills.map((x) => x.id));
  for (const o of readLibraryFile("archive-releases.json") as LibSkill[]) expect(ids.has(o.id), o.id).toBe(true);
});
