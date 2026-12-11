import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { safeId, safePath, type Library, type LibSkill, type Skill } from "@cubespace/protocol";
import { catalogSkill } from "./skills/catalog";
import type { Store } from "./store";

// 스킬: 라이브러리의 검증 목록 · 받기 · 내 PC에서 불러오기.
// 받은 글은 읽고 해시를 셈해 디스크에 쓸 뿐, 실행하거나 해석하지 않는다.

// 받은 사본의 판을 적는 파일(<data>/skills 안). 기록이 없는 옛 사본은 1판이다
export const VERSIONS_FILE = ".versions.json";

const DOWNLOAD_MS = 45_000;
const DOWNLOAD_MAX_MS = 300_000;
const PER_FILE_MS = 300;
const CONCURRENCY = 8;
// 파일이 많은 스킬은 한 개씩 300ms를 더 준다(45초 이상, 5분 이하)
const downloadLimit = (n: number) => Math.min(DOWNLOAD_MAX_MS, Math.max(DOWNLOAD_MS, n * PER_FILE_MS));
const CANT = "지금은 받을 수 없어요";
const REVOKED = "철회된 스킬이에요";

export const skillHash = (files: { path: string; text: string }[]) =>
  createHash("sha256")
    .update(files.map((f) => `${f.path}\0${f.text}`).join("\0"))
    .digest("hex");

export const rawUrl = (item: LibSkill, path: string) =>
  `https://raw.githubusercontent.com/${item.repo}/${item.commit}/${[...item.dir.split("/"), ...path.split("/")].map(encodeURIComponent).join("/")}`;

// 머리말(--- 사이)의 name · description 줄. 없으면 undefined
function frontmatter(md: string, key: string): string | undefined {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md);
  const line = m?.[1]!.split(/\r?\n/).find((l) => l.startsWith(`${key}:`));
  return (
    line
      ?.slice(key.length + 1)
      .trim()
      .replace(/^(["'])(.*)\1$/, "$2") || undefined
  );
}

export function createSkills(o: {
  dataDir: string;
  home: string;
  fetchText: (url: string) => Promise<string>;
  store: Store;
  library: () => Library;
}) {
  const root = join(o.dataDir, "skills");
  const installing = new Map<string, Promise<void>>();

  const has = (id: string) => existsSync(join(root, id));
  const revoked = (id: string) => o.library().skills.find((x) => x.id === id)?.state === "revoked";
  const readVersions = (): Record<string, number> => {
    try {
      const v: unknown = JSON.parse(readFileSync(join(root, VERSIONS_FILE), "utf8"));
      return typeof v === "object" && v !== null ? (v as Record<string, number>) : {};
    } catch {
      return {};
    }
  };
  // 임시 파일에 쓴 뒤 바꿔서 반쯤 쓴 기록이 남지 않게 한다
  function writeVersions(v: Record<string, number>) {
    mkdirSync(root, { recursive: true });
    const tmp = join(root, `${VERSIONS_FILE}.tmp`);
    writeFileSync(tmp, JSON.stringify(v));
    renameSync(tmp, join(root, VERSIONS_FILE));
  }
  const installedVersion = (id: string): number | null => (has(id) ? (readVersions()[id] ?? 1) : null);

  // 스냅샷 skills = 라이브러리 항목(받았는지는 폴더가 있고 철회되지 않았는지) + 내 PC 것
  function refresh() {
    o.store.change((s) => {
      const pc = s.skills.filter((k) => k.source === "pc");
      s.skills = [...o.library().skills.map((x) => catalogSkill(x, has(x.id))), ...pc];
    });
  }

  // 전체를 메모리로 받아 해시를 맞춘 뒤에야 임시 폴더에 쓰고 이름을 바꾼다: 반쯤 쓴 폴더가 받음으로 보이지 않는다
  async function download(item: LibSkill) {
    const tmp = join(root, `.tmp-${item.id}`);
    let expired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // 자리를 목록 순서대로 정해 두고 채운다: 해시는 응답 순서와 무관해야 한다
    const texts: string[] = [];
    const fetchAll = async () => {
      let next = 0;
      const worker = async () => {
        while (!expired && next < item.files.length) {
          const i = next++;
          texts[i] = await o.fetchText(rawUrl(item, item.files[i]!));
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, item.files.length) }, worker));
    };
    try {
      await Promise.race([
        fetchAll(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            expired = true;
            reject(new Error("시간 초과"));
          }, downloadLimit(item.files.length));
        }),
      ]);
    } catch {
      // 한 파일이 실패해도 나머지 작업자가 남은 파일을 계속 받지 않게 멈춘다
      expired = true;
      throw new Error(CANT);
    } finally {
      clearTimeout(timer);
    }
    const files = item.files.map((path, i) => ({ path, text: texts[i]! }));
    if (skillHash(files) !== item.sha256) throw new Error("받은 파일이 목록과 달라요");
    try {
      rmSync(tmp, { recursive: true, force: true }); // 이전에 끊긴 임시 폴더
      for (const f of files) {
        const file = join(tmp, f.path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, f.text);
      }
    } catch {
      rmSync(tmp, { recursive: true, force: true });
      throw new Error(CANT);
    }
    // 받는 사이 철회됐을 수 있으니 바꿔 넣기 직전에 지금 라이브러리에서 다시 본다
    if (revoked(item.id)) {
      rmSync(tmp, { recursive: true, force: true });
      throw new Error(REVOKED);
    }
    // 옛 사본은 .old로 비켜 두었다가 새 것이 자리 잡고 판 기록까지 쓴 뒤에 지운다: 실패하면 되돌린다
    const dest = join(root, item.id);
    const old = join(root, `.old-${item.id}`);
    let moved = false;
    let placed = false;
    try {
      rmSync(old, { recursive: true, force: true });
      if (existsSync(dest)) {
        renameSync(dest, old);
        moved = true;
      }
      renameSync(tmp, dest);
      placed = true;
      writeVersions({ ...readVersions(), [item.id]: item.version });
    } catch {
      // 새 사본이 자리를 잡았을 때만 지운다: 옛 사본을 비키지 못했으면 dest는 아직 쓰던 사본이다
      if (placed) rmSync(dest, { recursive: true, force: true });
      if (moved) renameSync(old, dest);
      rmSync(tmp, { recursive: true, force: true });
      throw new Error(CANT);
    }
    rmSync(old, { recursive: true, force: true });
  }

  // 같은 스킬은 동시에 한 번만 받는다(install과 update가 함께 불러도)
  function start(item: LibSkill): Promise<void> {
    const running = installing.get(item.id);
    if (running) return running;
    const p = download(item)
      .then(refresh)
      .finally(() => installing.delete(item.id));
    installing.set(item.id, p);
    return p;
  }

  function install(id: string): Promise<void> {
    const item = o.library().skills.find((x) => x.id === id);
    if (!item) return Promise.reject(new Error("목록에 없는 스킬이에요"));
    if (!safeId(id) || !item.files.every(safePath)) return Promise.reject(new Error("파일 경로가 잘못된 스킬이에요"));
    if (item.state === "revoked") return Promise.reject(new Error(REVOKED));
    const running = installing.get(id);
    if (running) return running;
    if ((installedVersion(id) ?? 0) >= item.version) return Promise.resolve();
    return start(item);
  }

  // 철회된 사본은 지우고 판이 오른 사본은 다시 받는다. 받아 둔 것만 건드리고, 하나가 실패해도 나머지를 한다
  async function update(): Promise<void> {
    // 철회는 다른 스킬을 받기 전에 끝낸다: 받는 동안에도 실행 복사에서 바로 빠진다
    refresh();
    const items = o.library().skills.filter((item) => safeId(item.id) && has(item.id));
    for (const item of items.filter((x) => x.state === "revoked")) {
      try {
        rmSync(join(root, item.id), { recursive: true, force: true });
        const v = readVersions();
        delete v[item.id];
        writeVersions(v);
      } catch {
        // 지우지 못해도 스냅샷은 철회로 보여 실행에서 빠진다
      }
    }
    try {
      for (const item of items) {
        if (item.state === "revoked" || !item.files.every(safePath)) continue;
        if ((installedVersion(item.id) ?? 0) >= item.version) continue;
        try {
          await start(item);
        } catch {
          // 이 스킬은 옛 사본이 그대로 남는다
        }
      }
    } finally {
      refresh();
    }
  }

  // <home>/.claude/skills/<이름>/SKILL.md만 읽는다. 사본은 SKILL.md 하나. 불러온 개수를 돌려준다
  function importLocal(): number {
    const base = join(o.home, ".claude", "skills");
    let names: string[];
    try {
      names = readdirSync(base);
    } catch {
      return 0;
    }
    const found: Skill[] = [];
    for (const name of names) {
      const src = join(base, name, "SKILL.md");
      let md: string;
      try {
        if (!statSync(src).isFile()) continue;
        md = readFileSync(src, "utf8");
      } catch {
        continue;
      }
      const id = `pc-${name}`;
      mkdirSync(join(root, id), { recursive: true });
      writeFileSync(join(root, id, "SKILL.md"), md);
      found.push({
        id,
        name: frontmatter(md, "name") ?? name,
        desc: frontmatter(md, "description") ?? "",
        title: frontmatter(md, "title"),
        category: frontmatter(md, "category"),
        purpose: frontmatter(md, "purpose"),
        source: "pc",
        url: null,
        installed: true,
        access: "write",
        license: null,
        version: 0,
      });
    }
    o.store.change((s) => {
      s.skills = [...s.skills.filter((k) => !found.some((f) => f.id === k.id)), ...found];
    });
    return found.length;
  }

  return { refresh, install, importLocal, update, installedVersion };
}
