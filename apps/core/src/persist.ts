import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  isAiTemplate,
  isGuide,
  guideContent,
  type Guide,
  type AiTemplate,
  checkPic,
  isStoredScene,
  filterSettings,
  pruneSettings,
  type CubeMode,
  type CubeSetting,
  type LedCustom,
  type LedPic,
  type Prefs,
  type Rules,
  type Skill,
  type Slot,
  type Snapshot,
  stageRunSettings,
  validPresetSettings,
  type Usage,
  validStageList,
  type WindowId,
} from "@cubespace/protocol";
import { battLevel } from "./api";
import { emptySnapshot, type Store } from "./store";

// 프리셋 · 큐브 등록과 전환 목록 · 맡은 창 · 아이콘 · rules · prefs · 내 PC 스킬을 --data 폴더의 JSON 파일에 저장한다.
// 창 목록 · 창 제목과 큐브의 연결 · 자리 · 배터리는 넣지 않는다(패드 · 창 프로그램이 다시 알려 준다).
// 맡은 창은 창 번호와 앱 이름으로 남기고, 창 프로그램이 붙었을 때 같은 번호의 같은 앱 창이 있어야 묶임이 남는다(winLink).

export type PersistedCube = {
  slot: Slot;
  name: string;
  mac4: string;
  mode: CubeMode;
  settings: CubeSetting[];
  current: number;
  effort?: 0 | 1 | 2; // 생각 세기. 이 칸이 없는 옛 파일은 보통(1)으로 읽는다
  window?: WindowId | null; // 맡은 창 번호(없으면 null). 이 칸이 없는 옛 파일도 읽는다
  app?: string | null; // 그 창의 앱 이름: 다시 켠 PC에서 같은 번호를 다른 창이 쓰면 묶지 않으려고
  icon?: string; // 등록 아이콘(REG_ICONS 키)
  sentScenes?: Record<number, number>; // 장면 → 올린 그림의 picKey. 이 칸이 없으면 모름
  onPad?: boolean; // 끌 때 패드 위였다: 다시 켠 뒤 식별되면 놓은 것으로 보지 않는다(I6)
};

export type Persisted = {
  v: 2;
  usages: Usage[];
  aiTemplates?: AiTemplate[];
  defaultGuide?: Guide;
  rules: Rules;
  prefs: Prefs;
  skills: Skill[]; // 내 PC에서 불러온 것만
  cubes: PersistedCube[];
  led?: LedCustom; // 옛 파일에는 없다
};
export const DATA_FILE = "cubespace.json";
export const FW_HISTORY_FILE = "firmware-hashes.json";
export const FW_HISTORY_MAX = 50;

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

const effortOf = (x: PersistedCube): 0 | 1 | 2 => (x.effort === 0 || x.effort === 2 ? x.effort : 1);

// 기본값과 같은 종류의 값인 칸만 남긴다(모르는 칸은 버린다)
function sameKinds<T extends object>(saved: object, base: T): T {
  const out = { ...base };
  for (const k of Object.keys(base) as (keyof T)[]) {
    const v = (saved as T)[k];
    if (typeof v === typeof base[k] && Array.isArray(v) === Array.isArray(base[k])) out[k] = v;
  }
  return out;
}

const isStrArr = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === "string");

const isSkill = (k: unknown): k is Skill =>
  isObj(k) &&
  typeof k.id === "string" &&
  typeof k.name === "string" &&
  typeof k.desc === "string" &&
  (k.title === undefined || typeof k.title === "string") &&
  (k.category === undefined || typeof k.category === "string") &&
  (k.purpose === undefined || typeof k.purpose === "string") &&
  (k.options === undefined || (Array.isArray(k.options) && k.options.every((option) => typeof option === "string"))) &&
  (k.features === undefined || isStrArr(k.features)) &&
  (k.strengths === undefined || isStrArr(k.strengths)) &&
  (k.limitations === undefined || isStrArr(k.limitations)) &&
  (k.example === undefined || typeof k.example === "string") &&
  (k.source === "list" || k.source === "pc") &&
  (k.url === null || typeof k.url === "string") &&
  typeof k.installed === "boolean" &&
  (k.access === "read" || k.access === "write") &&
  (k.license === null || typeof k.license === "string");

// 그림이 맞는 항목만 남긴다. 장면은 저장 장면 번호만
function cleanPics<K extends string | number>(saved: unknown, keep: (k: string) => boolean, key: (k: string) => K) {
  const out = {} as Record<K, LedPic>;
  if (!isObj(saved)) return out;
  for (const [k, v] of Object.entries(saved)) if (keep(k) && checkPic(v)) out[key(k)] = v;
  return out;
}
const cleanSent = (saved: unknown): Record<number, number> | undefined => {
  if (!isObj(saved)) return undefined;
  const out: Record<number, number> = {};
  for (const [k, v] of Object.entries(saved)) if (isStoredScene(Number(k)) && typeof v === "number") out[Number(k)] = v;
  return out;
};

// 손으로 고친 파일처럼 안쪽 값이 틀려도 켤 때마다 죽지 않게, 틀린 프리셋 · 줄 · 스킬 · 겹친 큐브만 버린다
function clean(d: Persisted): Persisted {
  const base = emptySnapshot().settings;
  const usages = d.usages
    .filter(
      (u) =>
        typeof u.frame === "string" &&
        (u.customStages !== true || validStageList(u.stages)) &&
        u.stages.every(
          (x: unknown) =>
            isObj(x) &&
            typeof x.key === "string" &&
            typeof x.title === "string" &&
            Array.isArray(x.tasks) &&
            Array.isArray(x.skills),
        ),
    )
    // 틀을 모르거나 과정이 틀과 달라도 남긴다(틀 맞추기 · 담기 · 시키기는 applyFrames · api가 한다).
    // 과정은 정한 칸만 남겨 옛 파일의 단계 파일 본문(md · sha256)을 버린다
    .map((u) => ({
      ...u,
      customStages: u.customStages === true || undefined,
      flags: Array.isArray(u.flags) ? u.flags : [], // 켤 때 applyLibrary가 flags를 읽는다
      stages: u.stages.map(({ key, title, access, provider, tasks, skills, model, effort }) => ({
        key,
        title,
        access,
        provider,
        tasks,
        skills,
        // 틀린 값은 그 단계만 기본값으로 돌린다
        ...(validPresetSettings({ model, effort }) && stageRunSettings({ model, effort })),
      })),
    }))
    .map((u) => (validPresetSettings(u.runSettings) ? u : { ...u, runSettings: undefined }))
    // 틀린 그림은 버리고 프리셋은 남긴다
    .map((u) => {
      if (u.led === undefined || checkPic(u.led)) return u;
      return { ...u, led: undefined };
    });
  const cubes: Persisted["cubes"] = [];
  for (const c of d.cubes) {
    if (cubes.some((x) => x.slot === c.slot || x.mac4 === c.mac4)) continue; // 슬롯 · mac4마다 앞의 것 하나
    const x = { ...c };
    filterSettings(x, (r: unknown) => isObj(r) && typeof r.usage === "string" && typeof r.stage === "string");
    pruneSettings(usages, x); // 버린 프리셋을 가리키던 줄도 뺀다
    for (const setting of x.settings) {
      const u = usages.find((u) => u.id === setting.usage);
      if (u && u.inRotation === undefined) u.inRotation = true;
    }
    const selected = x.settings[x.current];
    x.settings = selected ? [selected] : [];
    x.current = 0;
    // 앱 이름을 모르는 창은 같은 창인지 가릴 수 없어 묶지 않는다
    const app = typeof x.app === "string" ? x.app : null;
    x.window = typeof x.window === "string" && app !== null ? x.window : null;
    x.app = x.window ? app : null;
    x.icon = typeof x.icon === "string" ? x.icon : "heart";
    x.onPad = x.onPad === true;
    x.sentScenes = cleanSent(x.sentScenes);
    if (x.sentScenes === undefined) delete x.sentScenes;
    cubes.push(x);
  }
  return {
    v: 2,
    ...(isGuide(d.defaultGuide) && { defaultGuide: guideContent(d.defaultGuide) }),
    ...(Array.isArray(d.aiTemplates) && { aiTemplates: d.aiTemplates.filter(isAiTemplate) }),
    usages: usages.map((u) => ({ ...u, inRotation: u.inRotation ?? false })),
    rules: sameKinds(d.rules, base.rules),
    prefs: sameKinds(d.prefs, base.prefs),
    skills: d.skills.filter(isSkill),
    cubes,
    // 옛 파일에는 led가 없다: 없는 채로 두고 attachPersist가 기본값을 채운다
    ...(isObj(d.led)
      ? {
          led: {
            scenes: cleanPics(d.led.scenes, (k) => isStoredScene(Number(k)), Number),
            apps: cleanPics(d.led.apps, () => true, String),
          },
        }
      : {}),
  };
}

// 없으면 null. 못 읽는 파일(1판 포함)은 .bad로 옮기고 null
function readData(dir: string): Persisted | null {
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

export function loadData(dir: string): Persisted | null {
  const saved = readData(dir);
  return saved && clean(saved);
}

export const persistOf = (s: Snapshot): Persisted => ({
  v: 2,
  usages: s.usages,
  aiTemplates: s.aiTemplates,
  ...(s.defaultGuide && { defaultGuide: s.defaultGuide }),
  rules: s.settings.rules,
  prefs: s.settings.prefs,
  skills: s.skills.filter((k) => k.source === "pc"),
  led: s.led,
  cubes: s.cubes.map((c) => {
    const app = s.windows.find((w) => w.id === c.window)?.app ?? null;
    return {
      slot: c.slot,
      name: c.name,
      mac4: c.mac4,
      mode: c.mode,
      settings: c.settings,
      current: c.current,
      effort: c.effort,
      window: app === null ? null : c.window,
      app,
      icon: c.icon,
      sentScenes: c.sentScenes,
      onPad: c.xy !== null || c.state === "recog",
    };
  }),
});

// 되살린 묶임: 창 프로그램이 붙기 전까지 그 창을 "gone"(목록 · 고르기 · 패드 그림에 안 나옴)으로 둔다.
// 붙으면 winLink가 창 목록으로 바꾸며 같은 번호의 같은 앱 창이 없으면 묶임을 푼다
// 끌 때 패드 위였던 큐브는 패드가 다시 알려 줄 때까지 재인식 대기로 둔다(padLink)
function restoreWindow(s: Snapshot, c: Snapshot["cubes"][number], x: PersistedCube) {
  c.icon = x.icon ?? c.icon;
  if (x.window && x.app && !s.windows.some((w) => w.id === x.window)) {
    c.window = x.window;
    c.state = "run";
    s.windows.push({ id: x.window, app: x.app, title: "", owner: c.name, status: "gone" });
  }
  if (x.onPad) c.state = "recog";
}

// 저장 파일을 읽어 store에 되살리고, 그 뒤 바뀔 때마다 쓴다. 읽을 수 있는 2판 파일을 찾았으면 true
export function attachPersist(store: Store, dir: string): boolean {
  mkdirSync(dir, { recursive: true });
  const raw = readData(dir);
  const loaded = raw && clean(raw);
  const migrate = raw?.cubes.some((c) => c.settings.length > 1 || c.current !== 0);

  if (loaded) {
    store.change((s) => {
      s.usages = loaded.usages;
      s.aiTemplates = loaded.aiTemplates ?? [];
      if (loaded.defaultGuide) s.defaultGuide = loaded.defaultGuide;
      else delete s.defaultGuide;
      s.settings.rules = { ...s.settings.rules, ...loaded.rules };
      s.settings.prefs = { ...s.settings.prefs, ...loaded.prefs };
      s.skills = loaded.skills;
      s.led = loaded.led ?? { scenes: {}, apps: {} };
      for (const x of loaded.cubes) {
        // 같은 mac4의 큐브가 이미 있으면(개발 견본) 저장한 것만 얹는다
        const same = s.cubes.find((c) => c.mac4 === x.mac4);
        if (same) {
          Object.assign(same, {
            mode: x.mode,
            settings: x.settings,
            current: x.current,
            effort: effortOf(x),
            sentScenes: x.sentScenes,
          });
          restoreWindow(s, same, x);
          continue;
        }
        // 패드가 붙어 알려 줄 때까지 끊긴 채로 둔다
        const c: Snapshot["cubes"][number] = {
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
          effort: effortOf(x),
          sentScenes: x.sentScenes,
        };
        s.cubes.push(c);
        restoreWindow(s, c, x);
      }
      s.cubes.sort((a, b) => a.slot - b.slot);
    });
  }

  const text = () => JSON.stringify(persistOf(store.get()));
  let last = loaded && !migrate ? text() : "";

  function save() {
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
  }
  if (migrate) save();
  store.subscribe(save);
  return loaded !== null;
}

// 앱이 본 큐브 빌드 해시(16 hex 소문자) → 그 .bin의 수정 시각(ms). 최근 FW_HISTORY_MAX개만 쓴다.
// 큐브가 알린 해시가 어느 빌드인지(최신보다 오래됨 · 앱이 본 적 없음) 가르는 데 쓴다
export type FwHistory = Record<string, number>;

export function loadFwHistory(dir: string): FwHistory {
  try {
    const d: unknown = JSON.parse(readFileSync(join(dir, FW_HISTORY_FILE), "utf8"));
    if (!isObj(d) || Array.isArray(d)) return {};
    const out: FwHistory = {};
    for (const [k, v] of Object.entries(d))
      if (/^[0-9a-f]{16}$/.test(k) && typeof v === "number" && Number.isFinite(v)) out[k] = v;
    return recentFwHistory(out);
  } catch {
    return {};
  }
}

export const recentFwHistory = (h: FwHistory): FwHistory =>
  Object.fromEntries(
    Object.entries(h)
      .sort((a, b) => b[1] - a[1])
      .slice(0, FW_HISTORY_MAX),
  );

export function saveFwHistory(dir: string, history: FwHistory): void {
  try {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, FW_HISTORY_FILE);
    writeFileSync(file + ".tmp", JSON.stringify(recentFwHistory(history)));
    renameSync(file + ".tmp", file);
  } catch (e) {
    console.log(`[core] 해시 기록 저장 실패 ${(e as NodeJS.ErrnoException).code ?? ""}`);
  }
}
