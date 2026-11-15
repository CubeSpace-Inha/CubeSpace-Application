import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CubeSetting, Snapshot, Usage } from "@cubespace/protocol";
import { pruneSettings } from "./api";
import type { Store } from "./store";

// 용도와 큐브 세팅 전환 목록만 --data 폴더의 JSON 파일에 저장한다. 창 · 창 제목은 넣지 않는다(REQ-018).

export type Persisted = { v: 1; usages: Usage[]; cubes: { mac4: string; settings: CubeSetting[]; current: number }[] };
export const DATA_FILE = "cubespace.json";

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const readable = (d: unknown): d is Persisted =>
  isObj(d) &&
  d.v === 1 &&
  Array.isArray(d.usages) &&
  d.usages.every((u) => isObj(u) && typeof u.id === "string" && Array.isArray(u.stages)) &&
  Array.isArray(d.cubes) &&
  d.cubes.every(
    (c) => isObj(c) && typeof c.mac4 === "string" && Array.isArray(c.settings) && typeof c.current === "number",
  );

// 없으면 null. 못 읽는 파일은 .bad로 옮기고 null
export function loadData(dir: string): Persisted | null {
  const file = join(dir, DATA_FILE);
  if (!existsSync(file)) return null;
  try {
    const d: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (readable(d)) return d;
  } catch {
    // 아래에서 같이 처리한다
  }
  try {
    renameSync(file, file + ".bad");
  } catch {
    // 옮기지 못해도 빈 목록으로 시작한다
  }
  return null;
}

export const persistOf = (s: Snapshot): Persisted => ({
  v: 1,
  usages: s.usages,
  cubes: s.cubes.map((c) => ({ mac4: c.mac4, settings: c.settings, current: c.current })),
});

type Saved = Persisted["cubes"][number];

export function attachPersist(store: Store, dir: string) {
  mkdirSync(dir, { recursive: true });
  const loaded = loadData(dir);
  // 아직 등록되지 않은 큐브의 저장 세팅. 그 mac4의 큐브가 생기면 얹는다
  const pending = new Map<string, Saved>();

  function applyPending() {
    for (const x of pending.values()) pruneSettings(store.get().usages, x); // 용도가 바뀐 만큼 등록 전 세팅도 정리
    if (!store.get().cubes.some((c) => pending.has(c.mac4))) return;
    store.change((s) => {
      for (const c of s.cubes) {
        const x = pending.get(c.mac4);
        if (!x) continue;
        c.settings = x.settings;
        c.current = x.current;
        pending.delete(c.mac4);
      }
    });
  }

  if (loaded) {
    for (const x of loaded.cubes) pending.set(x.mac4, x);
    store.change((s) => (s.usages = loaded.usages));
    applyPending();
  }

  const text = () => {
    const p = persistOf(store.get());
    const on = new Set(p.cubes.map((c) => c.mac4));
    return JSON.stringify({ ...p, cubes: [...p.cubes, ...[...pending.values()].filter((x) => !on.has(x.mac4))] });
  };
  let last = loaded ? text() : "";

  store.subscribe(() => {
    applyPending();
    const t = text();
    if (t === last) return;
    last = t;
    try {
      const file = join(dir, DATA_FILE);
      writeFileSync(file + ".tmp", t);
      renameSync(file + ".tmp", file);
    } catch (e) {
      console.log(`[core] 저장 실패 ${(e as NodeJS.ErrnoException).code ?? ""}`);
      last = "";
    }
  });
}
