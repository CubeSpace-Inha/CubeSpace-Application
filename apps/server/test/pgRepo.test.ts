import { createHash, randomBytes } from "node:crypto";
import pg from "pg";
import { appIconPic, APP_ICON_KEY, REG_ICONS, SCENES } from "@cubespace/protocol";
import { loadSelectedLibrary } from "../src/selectedLibrary";
import releases from "../library/archive-releases.json";
import bundled from "../library/library.json";
import cubeLeds from "@cubespace/protocol/cube-led-v1.json";
import iconsV1 from "../../../packages/protocol/src/app-icons-v1.json";
import iconsV2 from "../../../packages/protocol/src/app-icons-v2.json";
import iconsV3 from "../../../packages/protocol/src/app-icons-v3.json";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import selection from "../../../docs/skill-archive-selection.json";
import { migrate, MIGRATIONS, pgRepo, storeSkillRelease, storeSkillWhen } from "../src/pgRepo";
import replacements from "../library/skill-replacements.json";
import type { FeedbackRow } from "../src/repo";
import { repoContract } from "./repoContract";

// 공개 항목이 아직 단일 파일뿐이라, 단일 · 여러 파일 시험 항목을 파일 값 뒤에 덧붙여 본다
const FAKE = vi.hoisted(() => ({ single: "시험-단일", multi: "시험-다중", text: "공개 항목 시험 원문" }));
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
      { ...base[0], id: FAKE.multi, files: ["SKILL.md", "extra.md"], sha256: sha("다중"), commit: "d".repeat(40) },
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

it("큐브 LED 아카이브에 모든 기본 장면과 앱·등록 도안이 들어 있다", () => {
  expect(cubeLeds.filter((led) => led.scene !== null).map((led) => [led.scene, led.name])).toEqual(
    SCENES.map(({ scene, name }) => [scene, name]),
  );
  const ids = cubeLeds.map((led) => led.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const key of Object.values(APP_ICON_KEY)) expect(ids).toContain(`app/${key}`);
  for (const key of Object.keys(REG_ICONS)) expect(ids).toContain(`registration/${key}`);
  const shake = cubeLeds.find((led) => led.scene === 25)!.animation.frames!;
  expect(shake).toHaveLength(18);
  expect(shake.reduce((ms, [duration]) => ms + duration, 0)).toBe(3740);
});

// 시험용 Postgres가 있을 때만 돈다: CUBESPACE_PG_URL=postgres://... pnpm test
// 기존 스키마는 건드리지 않고, 시험이 만든 임시 스키마 하나만 쓰고 지운다
describe.skipIf(!process.env.CUBESPACE_PG_URL)("pgRepo", () => {
  const url = process.env.CUBESPACE_PG_URL;
  const schema = `cubespace_test_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Pool({ connectionString: url, max: 1 });
  const pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}` });

  beforeAll(async () => {
    await admin.query(`create schema ${schema}`);
    // 접속 주소의 options가 search_path를 덮어쓰면 실제 표를 건드리므로, 확인되기 전에는 아무것도 하지 않는다
    const cur = await pool.query<{ s: string }>("select current_schema() as s");
    if (cur.rows[0]?.s !== schema) throw new Error("시험 스키마로 연결되지 않았어요");
    await migrate(pool);
    await migrate(pool);
  });
  afterAll(async () => {
    await pool.end();
    await admin.query(`drop schema if exists ${schema} cascade`);
    await admin.end();
  });

  it("migrate는 여러 번 불러도 각 이전을 한 번만 적는다", async () => {
    const r = await pool.query<{ n: number }>("select count(*)::int as n from migrations");
    expect(r.rows[0]!.n).toBe(MIGRATIONS.length);
  });

  it("storeSkillWhen은 표가 없으면 건너뛰고, 있으면 아는 id에만 when을 넣는다", async () => {
    const known = selection.skills[0]!;
    const client = await pool.connect();
    try {
      await client.query("begin");
      await storeSkillWhen(client);
      await client.query("create temporary table skill_archive(id text, metadata jsonb, source_markdown text)");
      const bare = selection.skills[1]!;
      await client.query(`insert into skill_archive values ($1, '{"a":1}'), ($2, null), ('없는-id', '{"a":2}')`, [
        known.id,
        bare.id,
      ]);
      await storeSkillWhen(client);
      await storeSkillWhen(client);
      const r = await client.query("select id, metadata from skill_archive order by id");
      const byId = Object.fromEntries(r.rows.map((x) => [x.id, x.metadata]));
      expect(byId[known.id]).toEqual({ a: 1, when: known.when });
      expect(byId[bare.id]).toEqual({ when: bare.when });
      expect(byId["없는-id"]).toEqual({ a: 2 });
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("when 반영이 실패해도 migrate는 끝난다", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await pool.query("create table skill_archive(id text, metadata json)");
      await pool.query("insert into skill_archive values ($1, '{}')", [selection.skills[0]!.id]);
      await expect(migrate(pool)).resolves.toBeUndefined();
      expect(spy).toHaveBeenCalledWith(expect.stringContaining("스킬 언제 쓰나 반영 실패"));
    } finally {
      spy.mockRestore();
      await pool.query("drop table if exists skill_archive");
    }
  });

  it("storeSkillRelease는 표가 없으면 건너뛰고, 메타데이터와 선정을 파일에 맞추며, 두 번 돌려도 같다", async () => {
    const [single, multi] = [FAKE.single, FAKE.multi].map((id) => releases.find((r) => r.id === id)!);
    const replaced = Object.keys(replacements)[0]!;
    const keep = "선정표 밖-유지";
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
      expect(first.sel.map((x) => x.skill_id).sort()).toEqual([keep, multi.id, single.id].sort());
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

  it("공개 반영이 실패해도 migrate는 끝난다", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await pool.query("create table skill_archive(id text, metadata json)");
      await pool.query("create table skill_archive_selection(skill_id text)");
      await expect(migrate(pool)).resolves.toBeUndefined();
      expect(spy).toHaveBeenCalledWith(expect.stringContaining("스킬 공개 반영 실패"));
    } finally {
      spy.mockRestore();
      await pool.query("drop table if exists skill_archive_selection, skill_archive");
    }
  });

  it("기존 사본의 가져오기 기록을 설치별로 이전한다", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(`create schema ${schema}_legacy`);
      await client.query(`set local search_path = ${schema}_legacy`);
      await client.query("create table installs (id text primary key)");
      await client.query(MIGRATIONS[4] as string);
      const source = "8638e9f0-5355-4bd8-87de-8e4e003ce903";
      await client.query("insert into installs values ('author'), ('reader')");
      await client.query("insert into guides (id, owner, name, body) values ($1, 'author', '원본', '원문')", [source]);
      await client.query(
        "insert into guides (id, owner, name, body, source) values ($1, 'reader', '사본', '편집한 원문', $2)",
        ["1638e9f0-5355-4bd8-87de-8e4e003ce903", source],
      );
      await client.query(MIGRATIONS[5] as string);
      expect((await client.query("select source, owner from guide_imports")).rows).toEqual([
        { source, owner: "reader" },
      ]);
      expect((await client.query("select body from guides where owner = 'reader'")).rows).toEqual([
        { body: "편집한 원문" },
      ]);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("두 번 이전한 뒤에도 큐브 LED 원본을 항목마다 하나씩 보관한다", async () => {
    const { rows } = await pool.query("select id, name, source, scene, animation from cube_led_archive order by id");
    expect(rows).toHaveLength(
      cubeLeds.length + Object.keys(iconsV1).length + Object.keys(iconsV2).length + Object.keys(iconsV3).length,
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const led of cubeLeds) expect(byId.get(led.id)).toEqual(led);
    const served = JSON.parse((await loadSelectedLibrary(pool)).body).appIcons;
    expect(Object.keys(served)).toHaveLength(51);
    for (const [version, icons] of [
      [1, iconsV1],
      [2, iconsV2],
      [3, iconsV3],
    ] as const) {
      for (const [name, glyph] of Object.entries(icons)) {
        const row = byId.get(`app-rgb-v${version}/${name}`);
        expect(row).toMatchObject({ name, scene: null });
        if ("source" in glyph) expect(row!.source).toBe(glyph.source);
        expect(row!.animation.images).toHaveLength(1);
        const layers = row!.animation.images[0] as { rgb: string; mask: string; level: number }[];
        expect(served[name]).toEqual(appIconPic(name));
        expect(layers.map((layer) => layer.rgb)).toEqual(glyph.palette);
        for (const [i, layer] of layers.entries()) {
          expect(layer.level).toBe(255);
          expect(layer.mask).toMatch(/^[0-9a-f]{16}$/);
          expect(BigInt(`0x${layer.mask}`).toString(2).padStart(64, "0")).toBe(
            [...glyph.rows.replaceAll(" ", "")].map((cell) => (cell === String(i + 1) ? "1" : "0")).join(""),
          );
        }
      }
    }
  });

  it("아카이브가 없는 DB와 이전 중인 DB에서 번들을 제공하고, 선정 후 검증한 원본만 공개한다", async () => {
    const client = await pool.connect();
    const skill = bundled.skills.find((s) => s.files.length > 1)!;
    const body = "무결성 시험용 원문";
    const sourceSha256 = createHash("sha256").update(body).digest("hex");
    const find = async () => (await loadSelectedLibrary(client)).skills.find((s) => s.id === skill.id);
    try {
      await client.query("begin");
      expect((await find())?.state).toBeUndefined();
      await client.query("create temporary table skill_archive(id text, metadata jsonb, source_markdown text)");
      expect((await find())?.state).toBeUndefined();
      await client.query("create temporary table skill_archive_selection(skill_id text)");
      await client.query("insert into skill_archive values($1,$2,$3)", [skill.id, { ...skill, sourceSha256 }, body]);
      expect((await find())?.state).toBe("hidden");
      await client.query("insert into skill_archive_selection values($1)", [skill.id]);
      expect(await find()).toMatchObject({ id: skill.id, sha256: skill.sha256 });
      expect((await find())?.state).toBeUndefined();
      await client.query("update skill_archive set source_markdown='변조'");
      expect((await find())?.state).toBe("hidden");
      const single = releases[0]!;
      await client.query("insert into skill_archive values($1,$2,$3)", [single.id, { ...single, sourceSha256 }, body]);
      await client.query("insert into skill_archive_selection values($1)", [single.id]);
      expect((await loadSelectedLibrary(client)).skills.find((s) => s.id === single.id)?.state).toBe("hidden");
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  repoContract(
    async () => {
      await pool.query("truncate feedback, drafts, usage, installs cascade");
      return pgRepo(pool);
    },
    {
      feedbackRows: async () => {
        const r = await pool.query<{ frame_version: number }>("select frame_version from feedback order by created_at");
        return r.rows.map((x) => ({ frameVersion: x.frame_version }) as FeedbackRow);
      },
    },
  );
});
