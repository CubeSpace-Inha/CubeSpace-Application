import type { Pool, PoolClient } from "pg";
import appIconsV1 from "../../../packages/protocol/src/app-icons-v1.json";
import appIconsV2 from "../../../packages/protocol/src/app-icons-v2.json";
import appIconsV3 from "../../../packages/protocol/src/app-icons-v3.json";
import cubeLedsV1 from "@cubespace/protocol/cube-led-v1.json";
import selection from "../../../docs/skill-archive-selection.json";
import archiveReleases from "../library/archive-releases.json";
import replacements from "../library/skill-replacements.json";
import { pgGuides } from "./guideRepo";
import type { Repo } from "./repo";

function storeAppIconRelease(
  version: number,
  catalog: Record<string, { palette: string[]; rows: string; source: string }>,
) {
  return async (db: PoolClient) => {
    const icons = Object.entries(catalog).map(([name, { palette, rows, source }]) => {
      const pixels = [...rows.replaceAll(" ", "")];
      const layers = palette.map((rgb, i) => {
        const bits = pixels.map((cell) => (cell === String(i + 1) ? "1" : "0")).join("");
        return {
          rgb,
          mask: BigInt("0b" + bits)
            .toString(16)
            .padStart(16, "0"),
          level: 255,
        };
      });
      return {
        id: `app-rgb-v${version}/${name}`,
        name,
        source,
        animation: { loop: false, images: [layers], frames: [[100, 0, 255]] },
      };
    });
    await db.query(
      `insert into cube_led_archive (id, name, source, animation)
       select id, name, source, animation from jsonb_to_recordset($1::jsonb)
       as led(id text, name text, source text, animation jsonb)`,
      [JSON.stringify(icons)],
    );
  };
}

// 번호는 배열 자리(1부터). 한 번 낸 이전은 고치지 않고 뒤에 덧붙인다
export const MIGRATIONS: (string | ((db: PoolClient) => Promise<void>))[] = [
  `create table installs (id text primary key, key_hash text not null unique, created_at timestamptz not null);
create table usage (day date not null, kind text not null, subject text not null, n integer not null default 0, tokens bigint not null default 0, primary key (day, kind, subject));
create table drafts (plan_id text primary key, install_id text not null references installs(id), prompt_version text not null, library_version text not null, size text not null, frame text not null, skills jsonb not null, purpose text, draft jsonb, created_at timestamptz not null);
create table feedback (id text primary key, install_id text not null references installs(id), plan_id text, prompt_version text, edited boolean, frame text not null, frame_version integer not null, items jsonb not null, created_at timestamptz not null);`,
  `create table skill_likes (install_id text not null references installs(id) on delete cascade,
     skill_id text not null, primary key (install_id, skill_id));
   create index skill_likes_by_skill on skill_likes(skill_id);`,
  async (db) => {
    await db.query(`create table cube_led_archive (
      id text primary key, name text not null, source text not null,
      scene smallint unique, animation jsonb not null
    )`);
    await db.query(
      `insert into cube_led_archive (id, name, source, scene, animation)
       select id, name, source, scene, animation from jsonb_to_recordset($1::jsonb)
       as led(id text, name text, source text, scene smallint, animation jsonb)`,
      [JSON.stringify(cubeLedsV1)],
    );
  },
  async (db) => {
    const icons = Object.entries(appIconsV1).map(([name, { palette, rows }]) => {
      const layers = palette.map((rgb, i) => {
        const mask = rows
          .split(" ")
          .map((row) => {
            const bits = [...row].map((cell) => (cell === String(i + 1) ? "1" : "0")).join("");
            return Number.parseInt(bits, 2).toString(16).padStart(2, "0");
          })
          .join("");
        return { rgb, mask, level: 255 };
      });
      return {
        id: `app-rgb-v1/${name}`,
        name,
        source: "CubeSpace-Application@1b138db7c7a50691426fa68b25a5f0efdac0aa4c",
        animation: { loop: false, images: [layers], frames: [[100, 0, 255]] },
      };
    });
    await db.query(
      `insert into cube_led_archive (id, name, source, animation)
       select id, name, source, animation from jsonb_to_recordset($1::jsonb)
       as led(id text, name text, source text, animation jsonb)`,
      [JSON.stringify(icons)],
    );
  },
  `create table guides (
     id uuid primary key, owner text not null references installs(id) on delete cascade,
     name text not null, body text not null, published boolean not null default false,
     source uuid references guides(id) on delete set null, unique (source, owner)
   );
   create index guides_by_owner on guides(owner);`,
  `create table guide_imports (
     source uuid not null references guides(id) on delete cascade,
     owner text not null references installs(id) on delete cascade,
     primary key (source, owner)
   );
   insert into guide_imports (source, owner) select source, owner from guides where source is not null;`,
  storeAppIconRelease(2, appIconsV2),
  storeAppIconRelease(3, appIconsV3),
];

// 표를 이 저장소 밖에서 만들기 때문에 번호 이전에 넣지 않는다. 한 번만 적히면 나중에 만든 표가 비게 된다
export async function storeSkillWhen(db: PoolClient): Promise<void> {
  if (!(await db.query("select to_regclass('skill_archive') as t")).rows[0]?.t) return;
  const skills = selection.skills.filter((s) => typeof s.when === "string");
  try {
    await db.query(
      `update skill_archive a set metadata = coalesce(a.metadata, '{}'::jsonb) || jsonb_build_object('when', w.line)
       from unnest($1::text[], $2::text[]) as w(id, line)
       where a.id = w.id and a.metadata->>'when' is distinct from w.line`,
      [skills.map((s) => s.id), skills.map((s) => s.when)],
    );
  } catch (e) {
    // 표의 열 종류나 권한을 알 수 없으니, 쓰기에 실패해도 서버 시작은 막지 않는다
    console.error(`[server] 스킬 언제 쓰나 반영 실패: ${(e as Error).message}`);
  }
}

// 공개 항목의 commit · sha256과 선정 id를 파일에 맞춘다. storeSkillWhen처럼 매번 돌고, 실패해도 서버 시작을 막지 않는다
export async function storeSkillRelease(db: PoolClient): Promise<void> {
  const {
    rows: [t],
  } = await db.query<{ archive: boolean; selection: boolean }>(
    "select to_regclass('skill_archive') is not null as archive, to_regclass('skill_archive_selection') is not null as selection",
  );
  if (!t?.archive || !t.selection) return;
  const ids = selection.skills.map((s) => s.id);
  try {
    // 여러 문장이 함께 반영되거나 함께 빠지게 한 트랜잭션으로 묶는다
    await db.query("begin");
    await db.query(
      `update skill_archive a set metadata = coalesce(a.metadata, '{}'::jsonb) || jsonb_build_object('commit', r.commit, 'sha256', r.sha256)
       from unnest($1::text[], $2::text[], $3::text[]) as r(id, commit, sha256)
       where a.id = r.id and (a.metadata->>'commit' is distinct from r.commit or a.metadata->>'sha256' is distinct from r.sha256)`,
      [archiveReleases.map((r) => r.id), archiveReleases.map((r) => r.commit), archiveReleases.map((r) => r.sha256)],
    );
    await db.query(
      `insert into skill_archive_selection (skill_id)
       select a.id from skill_archive a where a.id = any($1::text[])
         and not exists (select 1 from skill_archive_selection s where s.skill_id = a.id)`,
      [ids],
    );
    // 선정표에서 빠진 것은 대체된 원본뿐이다. 다른 id의 선정은 건드리지 않는다
    await db.query(
      "delete from skill_archive_selection where skill_id = any($1::text[]) and skill_id <> all($2::text[])",
      [Object.keys(replacements), ids],
    );
    await db.query("commit");
  } catch (e) {
    await db.query("rollback").catch(() => undefined);
    console.error(`[server] 스킬 공개 반영 실패: ${(e as Error).message}`);
  }
}

export async function migrate(pool: Pool): Promise<void> {
  const db = await pool.connect();
  try {
    // 서버 둘이 동시에 켜져도 한 쪽만 적용하게 잠근다
    await db.query("select pg_advisory_lock(7351001)");
    await db.query("create table if not exists migrations (id integer primary key)");
    for (const [i, migration] of MIGRATIONS.entries()) {
      const id = i + 1;
      if ((await db.query("select 1 from migrations where id = $1", [id])).rowCount) continue;
      await db.query("begin");
      try {
        if (typeof migration === "string") await db.query(migration);
        else await migration(db);
        await db.query("insert into migrations (id) values ($1)", [id]);
        await db.query("commit");
      } catch (e) {
        await db.query("rollback");
        throw e;
      }
    }
    await storeSkillWhen(db);
    await storeSkillRelease(db);
  } finally {
    await db.query("select pg_advisory_unlock(7351001)").catch(() => undefined);
    db.release();
  }
}

export function pgRepo(pool: Pool): Repo {
  return {
    guides: (owner, cmd) => pgGuides(pool, owner, cmd),
    async addInstall(id, keyHash, at) {
      await pool.query("insert into installs (id, key_hash, created_at) values ($1, $2, $3)", [
        id,
        keyHash,
        new Date(at),
      ]);
    },
    async installOf(keyHash) {
      const r = await pool.query<{ id: string }>("select id from installs where key_hash = $1", [keyHash]);
      return r.rows[0]?.id ?? null;
    },
    async syncSkillLikes(installId, selection, publicIds) {
      const db = await pool.connect();
      try {
        await db.query("begin");
        // 같은 설치의 요청은 취소와 추가를 한 번씩 순서대로 끝낸다. 다른 설치의 표는 동시에 받을 수 있다.
        await db.query("select id from installs where id = $1 for update", [installId]);
        await db.query("delete from skill_likes where install_id = $1 and not (skill_id = any($2::text[]))", [
          installId,
          selection,
        ]);
        await db.query(
          `insert into skill_likes (install_id, skill_id) select $1, unnest($2::text[])
           on conflict (install_id, skill_id) do nothing`,
          [installId, selection],
        );
        const totals = await db.query<{ skill_id: string; n: string }>(
          "select skill_id, count(*) as n from skill_likes where skill_id = any($1::text[]) group by skill_id",
          [publicIds],
        );
        await db.query("commit");
        return Object.fromEntries(totals.rows.map(({ skill_id, n }) => [skill_id, Number(n)]));
      } catch (e) {
        await db.query("rollback");
        throw e;
      } finally {
        db.release();
      }
    },
    async count(day, kind, subject) {
      const r = await pool.query<{ n: number; tokens: string }>(
        "select n, tokens from usage where day = $1 and kind = $2 and subject = $3",
        [day, kind, subject],
      );
      const row = r.rows[0];
      // bigint는 문자열로 온다
      return { n: row?.n ?? 0, tokens: Number(row?.tokens ?? 0) };
    },
    async take(day, kind, subject, limit) {
      if (limit <= 0) return false;
      const r = await pool.query(
        `insert into usage (day, kind, subject, n, tokens) values ($1, $2, $3, 1, 0)
         on conflict (day, kind, subject) do update set n = usage.n + 1 where usage.n < $4
         returning n`,
        [day, kind, subject, limit],
      );
      return r.rowCount === 1;
    },
    async bump(day, kind, subject, n, tokens) {
      await pool.query(
        `insert into usage (day, kind, subject, n, tokens) values ($1, $2, $3, $4, $5)
         on conflict (day, kind, subject) do update set n = usage.n + excluded.n, tokens = usage.tokens + excluded.tokens`,
        [day, kind, subject, n, tokens],
      );
    },
    async addDraft(d) {
      await pool.query(
        `insert into drafts (plan_id, install_id, prompt_version, library_version, size, frame, skills, purpose, draft, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          d.planId,
          d.installId,
          d.promptVersion,
          d.libraryVersion,
          d.size,
          d.frame,
          JSON.stringify(d.skills),
          d.purpose,
          d.draft === null ? null : JSON.stringify(d.draft),
          new Date(d.at),
        ],
      );
    },
    async draftOwner(planId) {
      const r = await pool.query<{ install_id: string }>("select install_id from drafts where plan_id = $1", [planId]);
      return r.rows[0]?.install_id ?? null;
    },
    async addFeedback(f) {
      await pool.query(
        `insert into feedback (id, install_id, plan_id, prompt_version, edited, frame, frame_version, items, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (id) do nothing`,
        [
          f.id,
          f.installId,
          f.planId,
          f.promptVersion,
          f.edited,
          f.frame,
          f.frameVersion,
          JSON.stringify(f.items),
          new Date(f.at),
        ],
      );
    },
  };
}
