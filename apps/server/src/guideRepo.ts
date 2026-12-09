import { randomUUID } from "node:crypto";
import {
  appliedGuideBody,
  type Guide,
  type GuideApply,
  type GuideCommand,
  type GuideItem,
  type GuideShelf,
} from "@cubespace/protocol";
import type { Pool, PoolClient } from "pg";

const POPULAR_LIMIT = 30;

type GuideRow = GuideItem & { owner: string };

function shelf(owner: string, rows: GuideRow[]): GuideShelf {
  const result: GuideShelf = { mine: [], popular: [] };
  for (const { owner: rowOwner, id, name, body, published, imports } of rows) {
    const item = { id, name, body, published, imports };
    if (rowOwner === owner) result.mine.push(item);
    else if (item.published) result.popular.push(item);
  }
  const byId = (a: GuideItem, b: GuideItem) => a.id.localeCompare(b.id);
  result.mine.sort(byId);
  result.popular.sort((a, b) => b.imports - a.imports || byId(a, b));
  result.popular = result.popular.slice(0, POPULAR_LIMIT);
  return result;
}

export function memoryGuides() {
  const entries = new Map<string, Guide & { owner: string; published: boolean; source: string | null }>();
  const imports = new Map<string, Set<string>>();
  function recordImport(source: string, owner: string) {
    const users = imports.get(source) ?? new Set<string>();
    users.add(owner);
    imports.set(source, users);
  }
  return async (owner: string, cmd: GuideCommand): Promise<GuideShelf | null> => {
    if (cmd.kind === "save") {
      const { name, body } = cmd.guide;
      const id = cmd.guide.id.toLowerCase();
      const row = entries.get(id);
      if (row && row.owner !== owner) return null;
      entries.set(id, { owner, id, name, body, published: row?.published ?? false, source: row?.source ?? null });
    } else if (cmd.kind === "publish") {
      const row = entries.get(cmd.id.toLowerCase());
      if (row?.owner !== owner) return null;
      row.published = cmd.published;
    } else if (cmd.kind === "apply") {
      const source = entries.get(cmd.sourceId.toLowerCase());
      const id = cmd.target.id.toLowerCase();
      const target = entries.get(id);
      const body = appliedGuideBody(cmd);
      if (!source?.published || source.owner === owner || source.body !== cmd.sourceBody || body === null) return null;
      if (target) {
        if (target.owner !== owner || target.name !== cmd.target.name || target.published !== cmd.targetPublished)
          return null;
        if (target.body !== body && (cmd.create || target.body !== cmd.target.body)) return null;
        target.body = body;
      } else {
        if (!cmd.create) return null;
        entries.set(id, { id, owner, name: cmd.target.name, body, published: false, source: null });
      }
      recordImport(source.id, owner);
    } else if (cmd.kind === "import") {
      const source = entries.get(cmd.id.toLowerCase());
      if (!source?.published || source.owner === owner) return null;
      if (![...entries.values()].some((g) => g.owner === owner && g.source === source.id)) {
        const id = randomUUID();
        entries.set(id, { owner, id, name: source.name, body: source.body, published: false, source: source.id });
      }
      recordImport(source.id, owner);
    }
    return shelf(
      owner,
      [...entries.values()].map((g) => ({ ...g, imports: imports.get(g.id)?.size ?? 0 })),
    );
  };
}

async function recordPgImport(db: PoolClient, source: string, owner: string) {
  await db.query("insert into guide_imports (source, owner) values ($1, $2) on conflict do nothing", [source, owner]);
}

async function applyGuide(db: PoolClient, owner: string, cmd: GuideApply): Promise<boolean> {
  const body = appliedGuideBody(cmd);
  if (body === null) return false;
  // 서로의 공개 지침을 동시에 적용해도 두 행을 같은 순서로 잠근다.
  const pair = await db.query<{ id: string; owner: string; published: boolean; body: string }>(
    "select id, owner, published, body from guides where id in ($1, $2) order by id for no key update",
    [cmd.sourceId, cmd.target.id],
  );
  const source = pair.rows.find((row) => row.id === cmd.sourceId.toLowerCase());
  if (!source?.published || source.owner === owner || source.body !== cmd.sourceBody) return false;
  const { id, name } = cmd.target;
  const write = cmd.create
    ? await db.query(
        `insert into guides (id, owner, name, body) values ($1, $2, $3, $4)
         on conflict (id) do update set body = excluded.body
         where guides.owner = excluded.owner and guides.name = excluded.name
           and guides.body = excluded.body and not guides.published`,
        [id, owner, name, body],
      )
    : await db.query(
        `update guides set body = $4 where id = $1 and owner = $2 and name = $3
         and published = $5 and body in ($4, $6)`,
        [id, owner, name, body, cmd.targetPublished, cmd.target.body],
      );
  if (write.rowCount !== 1) return false;
  await recordPgImport(db, source.id, owner);
  return true;
}

async function mutate(db: PoolClient, owner: string, cmd: Exclude<GuideCommand, { kind: "list" }>): Promise<boolean> {
  if (cmd.kind === "save") {
    const { id, name, body } = cmd.guide;
    const r = await db.query(
      `insert into guides (id, owner, name, body) values ($1, $2, $3, $4)
       on conflict (id) do update set name = excluded.name, body = excluded.body
       where guides.owner = excluded.owner`,
      [id, owner, name, body],
    );
    return r.rowCount === 1;
  }
  if (cmd.kind === "publish") {
    const r = await db.query("update guides set published = $3 where id = $1 and owner = $2", [
      cmd.id,
      owner,
      cmd.published,
    ]);
    return r.rowCount === 1;
  }
  if (cmd.kind === "apply") return applyGuide(db, owner, cmd);
  // 복사 중에는 원본의 공개 상태와 내용을 고정한다. 같은 설치의 재시도는 기존 사본을 그대로 둔다.
  const source = await db.query<Pick<Guide, "name" | "body">>(
    "select name, body from guides where id = $1 and owner <> $2 and published for share",
    [cmd.id, owner],
  );
  if (!source.rows[0]) return false;
  await db.query(
    `insert into guides (id, owner, name, body, source) values ($1, $2, $3, $4, $5)
     on conflict (source, owner) do nothing`,
    [randomUUID(), owner, source.rows[0].name, source.rows[0].body, cmd.id],
  );
  await recordPgImport(db, cmd.id, owner);
  return true;
}

export async function pgGuides(pool: Pool, owner: string, cmd: GuideCommand): Promise<GuideShelf | null> {
  const list = async (db: Pool | PoolClient) => {
    const r = await db.query<GuideRow>(
      `with visible as (
         select g.id, g.owner, (select count(*)::int from guide_imports i where i.source = g.id) as imports
         from guides g where g.owner = $1 or g.published
       ), popular as (
         select id, imports from visible where owner <> $1 order by imports desc, id limit $2
       ), selected as (
         select id, imports from visible where owner = $1 union all select id, imports from popular
       )
       select g.id, g.owner, g.name, g.body, g.published, selected.imports
       from selected join guides g on g.id = selected.id`,
      [owner, POPULAR_LIMIT],
    );
    return shelf(owner, r.rows);
  };
  if (cmd.kind === "list") return list(pool);
  const db = await pool.connect();
  try {
    await db.query("begin");
    const result = (await mutate(db, owner, cmd)) ? await list(db) : null;
    await db.query("commit");
    return result;
  } catch (e) {
    await db.query("rollback");
    throw e;
  } finally {
    db.release();
  }
}
