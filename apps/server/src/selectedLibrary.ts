import type { Pool } from "pg";
import bundled from "../library/library.json";
import selection from "../../../docs/skill-archive-selection.json";
import archiveReleases from "../library/archive-releases.json";
import { readAppIcons } from "./readAppIcons";
import { loadLibrary, type ServerLibrary } from "./library";

type SelectedRelease = { id: string; commit: string; sha256: string };

export function selectLibrary(library: ServerLibrary, rows: SelectedRelease[]): ServerLibrary {
  const selected = new Map(rows.map((r) => [r.id, r]));
  return loadLibrary({
    frames: library.frames,
    appIcons: library.appIcons,
    skills: library.skills.map((s) => {
      const row = selected.get(s.id);
      if (s.state || (row?.commit === s.commit && row.sha256 === s.sha256)) return s;
      return { ...s, state: "hidden" };
    }),
  });
}

// 번들 스킬과 선정 파일 id에 있는 공개 항목을 각자의 커밋 · 해시로 선정된 것으로 본다.
export function repoSelectionRows(skills: SelectedRelease[], ids: Set<string>): SelectedRelease[] {
  return skills.filter((s) => ids.has(s.id));
}

export async function loadSelectedLibrary(pool: Pick<Pool, "query">): Promise<ServerLibrary> {
  const {
    rows: [tables],
  } = await pool.query<{ archive: boolean; selection: boolean; leds: boolean }>(
    "select to_regclass('skill_archive') is not null as archive, to_regclass('skill_archive_selection') is not null as selection, to_regclass('cube_led_archive') is not null as leds",
  );
  const library = loadLibrary({
    frames: bundled.frames,
    skills: [...bundled.skills, ...archiveReleases],
    appIcons: tables.leds ? await readAppIcons(pool) : undefined,
  });
  if (!tables.archive || !tables.selection) {
    // 표가 없는 설치(운영)는 번들과 선정 파일의 공개 항목만 공개하고, 나머지는 숨겨 기존 프리셋 참조를 보존한다.
    const ids = new Set([...bundled.skills, ...selection.skills].map((s) => s.id));
    return selectLibrary(library, repoSelectionRows(library.skills, ids));
  }
  const { rows } = await pool.query<SelectedRelease>(
    `select a.id, a.metadata->>'commit' as commit, a.metadata->>'sha256' as sha256
       from skill_archive_selection s join skill_archive a on a.id = s.skill_id
      where a.id = any($1::text[])
        and encode(sha256(convert_to(a.source_markdown, 'UTF8')), 'hex') = a.metadata->>'sourceSha256'
        and (a.id <> all($2::text[]) or
             encode(sha256(convert_to('SKILL.md', 'UTF8') || decode('00','hex') ||
                           convert_to(a.source_markdown, 'UTF8')), 'hex') = a.metadata->>'sha256')`,
    [
      library.skills.map((s) => s.id),
      library.skills.filter((s) => s.files.length === 1 && s.files[0] === "SKILL.md").map((s) => s.id),
    ],
  );
  return selectLibrary(library, rows);
}
