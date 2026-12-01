import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CubeMode, CubeSetting, Prefs, Rules, Skill, Slot, Snapshot, Usage } from "@cubespace/protocol";
import { battLevel } from "./api";
import type { Store } from "./store";

// 프리셋 · 큐브 등록과 전환 목록 · rules · prefs · 내 PC 스킬을 --data 폴더의 JSON 파일에 저장한다.
// 창 · 창 제목과 큐브의 연결 · 자리 · 배터리는 넣지 않는다(REQ-018, 패드가 다시 알려 준다).

export type Persisted = {
  v: 2;
  usages: Usage[];
  rules: Rules;
  prefs: Prefs;
  skills: Skill[]; // 내 PC에서 불러온 것만
  cubes: { slot: Slot; name: string; mac4: string; mode: CubeMode; settings: CubeSetting[]; current: number }[];
};
export const DATA_FILE = "cubespace.json";

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const readable = (d: unknown): d is Persisted =>
  isObj(d) &&
  d.v === 2 &&
  Array.isArray(d.usages) &&
  d.usages.every(
    (u) => isObj(u) && typeof u.id === "string" && Array.isArray(u.priorities) && Array.isArray(u.stages),
  ) &&
  isObj(d.rules) &&
  isObj(d.prefs) &&
  Array.isArray(d.skills) &&
  Array.isArray(d.cubes) &&
  d.cubes.every(
    (c) =>
      isObj(c) &&
      [0, 1, 2, 3, 4, 5].includes(c.slot as number) &&
      typeof c.name === "string" &&
      typeof c.mac4 === "string" &&
      (c.mode === "window" || c.mode === "ai") &&
      Array.isArray(c.settings) &&
      typeof c.current === "number",
  );

// 없으면 null. 못 읽는 파일(1판 포함)은 .bad로 옮기고 null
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
  v: 2,
  usages: s.usages,
  rules: s.settings.rules,
  prefs: s.settings.prefs,
  skills: s.skills.filter((k) => k.source === "pc"),
  cubes: s.cubes.map((c) => ({
    slot: c.slot,
    name: c.name,
    mac4: c.mac4,
    mode: c.mode,
    settings: c.settings,
    current: c.current,
  })),
});

// 저장 파일을 읽어 store에 되살리고, 그 뒤 바뀔 때마다 쓴다. 읽을 수 있는 2판 파일을 찾았으면 true
export function attachPersist(store: Store, dir: string): boolean {
  mkdirSync(dir, { recursive: true });
  const loaded = loadData(dir);

  if (loaded) {
    store.change((s) => {
      s.usages = loaded.usages;
      s.settings.rules = { ...s.settings.rules, ...loaded.rules };
      s.settings.prefs = { ...s.settings.prefs, ...loaded.prefs };
      s.skills = loaded.skills;
      for (const x of loaded.cubes) {
        // 같은 mac4의 큐브가 이미 있으면(개발 견본) 저장한 것만 얹는다
        const same = s.cubes.find((c) => c.mac4 === x.mac4);
        if (same) {
          Object.assign(same, { mode: x.mode, settings: x.settings, current: x.current });
          continue;
        }
        // 패드가 붙어 알려 줄 때까지 끊긴 채로 둔다
        s.cubes.push({
          slot: x.slot,
          name: x.name,
          mac4: x.mac4,
          mode: x.mode,
          settings: x.settings,
          current: x.current,
          link: "down",
          downReason: "link",
          battPct: null,
          battLevel: battLevel(null),
          state: "idle",
          xy: null,
          window: null,
          icon: "heart",
          docked: false,
          charging: false,
        });
      }
      s.cubes.sort((a, b) => a.slot - b.slot);
    });
  }

  const text = () => JSON.stringify(persistOf(store.get()));
  let last = loaded ? text() : "";

  store.subscribe(() => {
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
  return loaded !== null;
}
