import type { Pool } from "pg";
import bundled from "../library/library.json";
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
    // 아카이브 도입 전의 설치에서도 기존 프리셋과 캐시가 참조하는 id를 보존한다.
    return selectLibrary(library, bundled.skills);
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
