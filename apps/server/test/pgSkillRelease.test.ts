import { createHash, randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import releases from "../library/archive-releases.json";
import replacements from "../library/skill-replacements.json";
import { loadSelectedLibrary } from "../src/selectedLibrary";
import { migrate, storeSkillRelease } from "../src/pgRepo";

// 공개 항목이 아직 단일 파일뿐이라, 단일 · 여러 파일 시험 항목을 파일 값 뒤에 덧붙여 본다.
// 이 mock이 다른 PG 시험에 번지지 않게 이 파일에만 둔다. 다중 파일 sha256은 앱과 같은 식(경로 NUL 글 NUL ...)이다
const FAKE = vi.hoisted(() => ({
  single: "test-single",
  multi: "test-multi",
  text: "공개 항목 시험 원문",
  extra: "추가 원문",
}));
vi.mock("../library/archive-releases.json", async (original) => {
  const { createHash } = await import("node:crypto");
  const base = (await original<{ default: Record<string, unknown>[] }>()).default;
  const sha = (x: string) => createHash("sha256").update(x).digest("hex");
  return {
    default: [
      ...base,
      {
        ...base[0],
        id: FAKE.single,
        files: ["SKILL.md"],
        sha256: sha("SKILL.md\0" + FAKE.text),
        commit: "c".repeat(40),
      },
      {
        ...base[0],
        id: FAKE.multi,
        files: ["SKILL.md", "extra.md"],
        sha256: sha(`SKILL.md\0${FAKE.text}\0extra.md\0${FAKE.extra}`),
        commit: "d".repeat(40),
      },
    ],
  };
});
vi.mock("../../../docs/skill-archive-selection.json", async (original) => {
  const base = (await original<{ default: { skills: { id: string }[] } }>()).default;
  // 대체된 원본 하나는 선정표에서 빠진 것으로 본다
  const gone = Object.keys((await import("../library/skill-replacements.json")).default)[0];
  const skills = base.skills.filter((s) => s.id !== gone);
  return { default: { ...base, skills: [...skills, { id: FAKE.single }, { id: FAKE.multi }] } };
});

describe.skipIf(!process.env.CUBESPACE_PG_URL)("storeSkillRelease", () => {
  const url = process.env.CUBESPACE_PG_URL;
  const schema = `cubespace_test_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Pool({ connectionString: url, max: 1 });
  const pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}` });

  beforeAll(async () => {
    await admin.query(`create schema ${schema}`);
    const cur = await pool.query<{ s: string }>("select current_schema() as s");
    if (cur.rows[0]?.s !== schema) throw new Error("시험 스키마로 연결되지 않았어요");
    await migrate(pool);
  });
  afterAll(async () => {
    await pool.end();
    await admin.query(`drop schema if exists ${schema} cascade`);
    await admin.end();
  });

  it("storeSkillRelease는 표가 없으면 건너뛰고, 메타데이터와 선정을 파일에 맞추며, 두 번 돌려도 같다", async () => {
    const [single, multi] = [FAKE.single, FAKE.multi].map((id) => releases.find((r) => r.id === id)!);
    const replaced = Object.keys(replacements)[0]!;
    const keep = "keep-outside";
    const client = await pool.connect();
    try {
      await storeSkillRelease(client);
      await client.query("create table skill_archive(id text primary key, metadata jsonb, source_markdown text)");
      await storeSkillRelease(client);
      await client.query("create table skill_archive_selection(skill_id text primary key)");
      const sourceSha256 = createHash("sha256").update(FAKE.text).digest("hex");
      await client.query(
        `insert into skill_archive values ($1, '{"a":1,"commit":"old"}', $4), ($2, null, $4), ($3, '{}', $4), ($5, '{}', $4)`,
        [single.id, multi.id, replaced, FAKE.text, keep],
      );
      await client.query("insert into skill_archive_selection values ($1), ($2)", [replaced, keep]);
      const snapshot = async () => ({
        meta: (await client.query("select id, metadata from skill_archive order by id")).rows,
        sel: (await client.query("select skill_id from skill_archive_selection order by skill_id")).rows,
      });
      await storeSkillRelease(client);
      const first = await snapshot();
      await storeSkillRelease(client);
      expect(await snapshot()).toEqual(first);
      const byId = Object.fromEntries(first.meta.map((x) => [x.id, x.metadata]));
      expect(byId[single.id]).toEqual({ a: 1, commit: single.commit, sha256: single.sha256 });
      expect(byId[multi.id]).toEqual({ commit: multi.commit, sha256: multi.sha256 });
      // 선정표가 기준이라 파일에 없는 선정은 대체된 원본이 아니어도 지운다
      expect(first.sel.map((x) => x.skill_id).sort()).toEqual([multi.id, single.id].sort());
      // 같은 값이면 행을 다시 쓰지 않는다
      const xmin = async () =>
        (await client.query("select xmin::text from skill_archive where id = $1", [single.id])).rows;
      const before = await xmin();
      await storeSkillRelease(client);
      expect(await xmin()).toEqual(before);
      // 동기화 뒤에는 단일 · 여러 파일 공개 항목이 숨김 없이 나온다(원문 무결성은 SQL이 확인한다)
      await client.query("update skill_archive set metadata = metadata || $1::jsonb where id = any($2::text[])", [
        { sourceSha256 },
        [single.id, multi.id],
      ]);
      const served = (await loadSelectedLibrary(client)).skills;
      expect(served.find((s) => s.id === single.id)).toMatchObject({ id: single.id, sha256: single.sha256 });
      expect(served.find((s) => s.id === single.id)?.state).toBeUndefined();
      expect(served.find((s) => s.id === multi.id)).toMatchObject({ id: multi.id, sha256: multi.sha256 });
      expect(served.find((s) => s.id === multi.id)?.state).toBeUndefined();
    } finally {
      client.release();
      await pool.query("drop table if exists skill_archive_selection, skill_archive");
    }
  });
});
