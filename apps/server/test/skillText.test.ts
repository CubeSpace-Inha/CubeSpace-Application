import { readFileSync } from "node:fs";
import type { LibSkill } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { checkSkillText } from "../scripts/skillRelease/text";
import { readLibraryFile } from "./helpers";

const read = (url: string) => JSON.parse(readFileSync(new URL(url, import.meta.url), "utf8")) as unknown;
const FIELDS = ["features", "strengths", "limitations"] as const;

const selection = () => (read("../../../docs/skill-archive-selection.json") as { skills: LibSkill[] }).skills;
const bundled = () => (readLibraryFile("library.json") as { skills: LibSkill[] }).skills;
const releases = () => readLibraryFile("archive-releases.json") as LibSkill[];
const list = () => read("../../core/src/skills/list.json") as LibSkill[];

it("공개 · 번들 스킬의 기능 · 장점 · 한계가 글 규칙을 지킨다", () => {
  // 선정표가 원천이다. 선정표에 없는 번들 스킬은 번들 파일의 글을 본다
  const sel = new Map(selection().map((s) => [s.id, s]));
  const ids = new Set([...releases().map((s) => s.id), ...bundled().map((s) => s.id)]);
  expect(ids.size).toBeGreaterThan(0);
  for (const id of ids) {
    const s = sel.get(id) ?? bundled().find((b) => b.id === id);
    expect(s, id).toBeDefined();
    expect(checkSkillText(s!), id).toEqual([]);
  }
});

it("선정표 · 공개 명세 · 번들 · 앱 기본 목록의 세 칸이 같다", () => {
  const sel = new Map(selection().map((s) => [s.id, s]));
  const bundledAll = bundled();
  const sources: [string, LibSkill[]][] = [
    ["archive-releases", releases()],
    ["library", bundledAll],
    ["list", list()],
  ];
  for (const [name, skills] of sources) {
    for (const o of skills) {
      // 선정표에 없는 항목은 번들 파일이 원천이다
      const src = sel.get(o.id) ?? bundledAll.find((b) => b.id === o.id);
      if (!src) continue;
      for (const f of FIELDS) expect(o[f], `${name} ${o.id} ${f}`).toEqual(src[f]);
      expect(checkSkillText(o), `${name} ${o.id}`).toEqual([]);
    }
  }
});
