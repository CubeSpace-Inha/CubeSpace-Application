import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, MIGRATIONS, pgRepo } from "../src/pgRepo";
import type { FeedbackRow } from "../src/repo";
import { repoContract } from "./repoContract";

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
