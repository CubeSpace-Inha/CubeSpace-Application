import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, MIGRATIONS, pgRepo } from "../src/pgRepo";
import type { FeedbackRow } from "../src/repo";
import { repoContract } from "./repoContract";

// 시험용 Postgres가 있을 때만 돈다(public 스키마를 지우니 버려도 되는 DB로): CUBESPACE_PG_URL=postgres://... pnpm test
describe.skipIf(!process.env.CUBESPACE_PG_URL)("pgRepo", () => {
  const pool = new pg.Pool({ connectionString: process.env.CUBESPACE_PG_URL });
  beforeAll(async () => {
    await pool.query("drop schema public cascade; create schema public");
    await migrate(pool);
    await migrate(pool);
  });
  afterAll(() => pool.end());

  it("migrate는 여러 번 불러도 각 이전을 한 번만 적는다", async () => {
    const r = await pool.query<{ n: number }>("select count(*)::int as n from migrations");
    expect(r.rows[0]!.n).toBe(MIGRATIONS.length);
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
