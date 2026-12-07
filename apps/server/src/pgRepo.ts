import type { Pool } from "pg";
import type { Repo } from "./repo";

// 번호는 배열 자리(1부터). 한 번 낸 이전은 고치지 않고 뒤에 덧붙인다
export const MIGRATIONS: string[] = [
  `create table installs (id text primary key, key_hash text not null unique, created_at timestamptz not null);
create table usage (day date not null, kind text not null, subject text not null, n integer not null default 0, tokens bigint not null default 0, primary key (day, kind, subject));
create table drafts (plan_id text primary key, install_id text not null references installs(id), prompt_version text not null, library_version text not null, size text not null, frame text not null, skills jsonb not null, purpose text, draft jsonb, created_at timestamptz not null);
create table feedback (id text primary key, install_id text not null references installs(id), plan_id text, prompt_version text, edited boolean, frame text not null, frame_version integer not null, items jsonb not null, created_at timestamptz not null);`,
  `create table skill_likes (install_id text not null references installs(id) on delete cascade,
     skill_id text not null, primary key (install_id, skill_id));
   create index skill_likes_by_skill on skill_likes(skill_id);`,
];

export async function migrate(pool: Pool): Promise<void> {
  const db = await pool.connect();
  try {
    // 서버 둘이 동시에 켜져도 한 쪽만 적용하게 잠근다
    await db.query("select pg_advisory_lock(7351001)");
    await db.query("create table if not exists migrations (id integer primary key)");
    for (const [i, sql] of MIGRATIONS.entries()) {
      const id = i + 1;
      if ((await db.query("select 1 from migrations where id = $1", [id])).rowCount) continue;
      await db.query("begin");
      try {
        await db.query(sql);
        await db.query("insert into migrations (id) values ($1)", [id]);
        await db.query("commit");
      } catch (e) {
        await db.query("rollback");
        throw e;
      }
    }
  } finally {
    await db.query("select pg_advisory_unlock(7351001)").catch(() => undefined);
    db.release();
  }
}

export function pgRepo(pool: Pool): Repo {
  return {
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
