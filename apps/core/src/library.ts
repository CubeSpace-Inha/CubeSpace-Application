import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  compatible,
  DEFAULT_FRAMES,
  isBundledAppPic,
  parseLibrary,
  type Library,
  type Snapshot,
} from "@cubespace/protocol";
import { applyFrames } from "./frames";
import { DEFAULT_SKILLS } from "./skills/catalog";
import type { Store } from "./store";

// 라이브러리(틀 · 스킬 목록): 앱 기본본 < 저장본(library.json). 서버에서 받은 새 판은 offer로 들어온다.
// 이미 낸 틀 · 스킬에서 바꾸면 안 되는 것을 어긴 판은 받지 않는다(compatible).

export const LIBRARY_FILE = "library.json"; // { url: string | null; library: Library }

export const DEFAULT_LIBRARY: Library = {
  version: "default",
  frames: DEFAULT_FRAMES,
  skills: DEFAULT_SKILLS,
};

// 이전 앱·서버가 배포한 13개 목록도 읽어야 저장된 철회 상태와 설치 판을 보존한다.
const catalogAdditions = new Set([
  "openai-skills-define-goal",
  "obsidianmd-obsidian-skills-json-canvas",
  "phuryn-pm-skills-create-prd",
]);

function compatibleWithCurrent(current: Library, next: Library) {
  if (current !== DEFAULT_LIBRARY || next.skills.some((s) => catalogAdditions.has(s.id)))
    return compatible(current, next);
  return compatible({ ...current, skills: current.skills.filter((s) => !catalogAdditions.has(s.id)) }, next);
}

export type LibraryLink = {
  current(): Library;
  offer(raw: unknown): boolean;
  onChange(fn: (lib: Library) => void): () => void;
};

// 철회된 스킬을 단 프리셋에 revoked 표시를 붙인다(이미 있으면 그대로)
function applyLibrary(s: Snapshot, lib: Library): void {
  applyFrames(s, lib.frames);
  const changed = Object.entries(lib.appIcons ?? {}).filter(([name, pic]) => !isBundledAppPic(name, pic));
  if (changed.length) s.appIconCatalog = Object.fromEntries(changed);
  else delete s.appIconCatalog;
  const revoked = new Set(lib.skills.filter((k) => k.state === "revoked").map((k) => k.id));
  for (const u of s.usages) {
    if (u.flags.includes("revoked") || !u.stages.some((x) => x.skills.some((id) => revoked.has(id)))) continue;
    u.flags = [...u.flags, "revoked"];
  }
}

function load(dir: string, url: string | null, log: (m: string) => void): Library {
  const file = join(dir, LIBRARY_FILE);
  if (!existsSync(file)) return DEFAULT_LIBRARY;
  try {
    // 다른 서버(로컬 → 운영 등)에서 받은 판은 판 번호가 이어지지 않으니 쓰지 않는다.
    // 클라우드가 꺼져 있으면 받을 판도 없으니 어느 서버의 것이든 마지막 저장본을 쓴다
    const raw = JSON.parse(readFileSync(file, "utf8")) as { url?: unknown; library?: unknown } | null;
    const saved = url === null || raw?.url === url ? parseLibrary(raw?.library) : null;
    if (saved && compatibleWithCurrent(DEFAULT_LIBRARY, saved)) return saved;
  } catch {
    // 못 읽는 파일도 아래에서 같이 버린다
  }
  // 파일은 지우지 않는다: 내용은 로그에 남기지 않는다
  log("[core] 라이브러리 저장본 버림");
  return DEFAULT_LIBRARY;
}

// url은 cloudUrl()이 돌려준 서버 주소(꺼져 있으면 null). 저장본은 이 주소에 묶인다(꺼져 있을 때는 묶지 않는다)
export function createLibrary(o: {
  store: Store;
  dataDir?: string;
  url: string | null;
  log: (m: string) => void;
}): LibraryLink {
  let cur = o.dataDir ? load(o.dataDir, o.url, o.log) : DEFAULT_LIBRARY;
  const listeners = new Set<(lib: Library) => void>();
  o.store.change((s) => applyLibrary(s, cur));

  return {
    current: () => cur,
    offer(raw) {
      const next = parseLibrary(raw);
      // 판 번호가 같아도 내용이 다르면 받는다: when을 모르던 옛 앱이 같은 판으로 저장했을 수 있다
      if (!next || (next.version === cur.version && JSON.stringify(next) === JSON.stringify(cur))) return false;
      if (!compatibleWithCurrent(cur, next)) {
        o.log("[core] 라이브러리 버림: 맞지 않음");
        return false;
      }
      if (o.dataDir) {
        try {
          mkdirSync(o.dataDir, { recursive: true });
          const file = join(o.dataDir, LIBRARY_FILE);
          writeFileSync(file + ".tmp", JSON.stringify({ url: o.url, library: next }), { mode: 0o600 });
          renameSync(file + ".tmp", file);
        } catch (e) {
          o.log(`[core] 라이브러리 저장 실패 ${(e as NodeJS.ErrnoException).code ?? ""}`);
          return false;
        }
      }
      cur = next;
      o.store.change((s) => applyLibrary(s, next));
      for (const fn of listeners) fn(next);
      return true;
    },
    onChange(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
}
