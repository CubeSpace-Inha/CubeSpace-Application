import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Skill } from "@cubespace/protocol";
import list from "./skills/list.json";
import type { Store } from "./store";

// 스킬: 앱에 든 검증 목록(list.json, scripts/build-skill-list.mjs가 만든다) · 받기 · 내 PC에서 불러오기.
// 받은 글은 읽고 해시를 셈해 디스크에 쓸 뿐, 실행하거나 해석하지 않는다.

export type ListItem = {
  id: string;
  name: string;
  desc: string;
  repo: string;
  commit: string;
  dir: string;
  files: string[];
  sha256: string;
  access: "read" | "write";
  license: string;
};

// 목록을 읽는 곳은 여기 한 군데다(나중에 다른 출처로 바꿀 때 이 줄만 바뀐다)
export const LIST: ListItem[] = list as ListItem[];

const DOWNLOAD_MS = 45_000;
const CANT = "지금은 받을 수 없어요";

export const skillHash = (files: { path: string; text: string }[]) =>
  createHash("sha256")
    .update(files.map((f) => `${f.path}\0${f.text}`).join("\0"))
    .digest("hex");

export const rawUrl = (item: ListItem, path: string) =>
  `https://raw.githubusercontent.com/${item.repo}/${item.commit}/${[...item.dir.split("/"), ...path.split("/")].map(encodeURIComponent).join("/")}`;

// 목록이 나중에 서버에서 오더라도 주소를 만들거나 쓰기 전에 스킬 폴더 밖을 가리키는 id · 파일 경로를 막는다
export const safeId = (id: string) => /^[A-Za-z0-9._-]+$/.test(id) && id !== "." && id !== "..";
const safePath = (p: string) => p !== "" && !p.startsWith("/") && !p.includes("\\") && !p.split("/").includes("..");

const sourceUrl = (item: ListItem) => `https://github.com/${item.repo}/tree/${item.commit}/${item.dir}`;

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
}) {
  const root = join(o.dataDir, "skills");
  const installing = new Map<string, Promise<void>>();

  // 스냅샷 skills = 목록 항목(받았는지는 폴더가 있는지) + 내 PC 것
  function refresh() {
    o.store.change((s) => {
      const pc = s.skills.filter((k) => k.source === "pc");
      s.skills = [
        ...LIST.map((x): Skill => ({
          id: x.id,
          name: x.name,
          desc: x.desc,
          source: "list",
          url: sourceUrl(x),
          installed: existsSync(join(root, x.id)),
          access: x.access,
          license: x.license,
        })),
        ...pc,
      ];
    });
  }

  // 전체를 메모리로 받아 해시를 맞춘 뒤에야 임시 폴더에 쓰고 이름을 바꾼다: 반쯤 쓴 폴더가 받음으로 보이지 않는다
  async function download(item: ListItem) {
    const tmp = join(root, `.tmp-${item.id}`);
    let expired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const files: { path: string; text: string }[] = [];
    const fetchAll = async () => {
      for (const path of item.files) {
        if (expired) return;
        files.push({ path, text: await o.fetchText(rawUrl(item, path)) });
      }
    };
    try {
      await Promise.race([
        fetchAll(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            expired = true;
            reject(new Error("시간 초과"));
          }, DOWNLOAD_MS);
        }),
      ]);
    } catch {
      throw new Error(CANT);
    } finally {
      clearTimeout(timer);
    }
    if (skillHash(files) !== item.sha256) throw new Error("받은 파일이 목록과 달라요");
    try {
      rmSync(tmp, { recursive: true, force: true }); // 이전에 끊긴 임시 폴더
      for (const f of files) {
        const file = join(tmp, f.path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, f.text);
      }
      renameSync(tmp, join(root, item.id));
    } catch {
      rmSync(tmp, { recursive: true, force: true });
      throw new Error(CANT);
    }
  }

  function install(id: string): Promise<void> {
    const item = LIST.find((x) => x.id === id);
    if (!item) return Promise.reject(new Error("목록에 없는 스킬이에요"));
    if (!safeId(id) || !item.files.every(safePath)) return Promise.reject(new Error("파일 경로가 잘못된 스킬이에요"));
    const running = installing.get(id);
    if (running) return running;
    if (existsSync(join(root, id))) return Promise.resolve();
    const p = download(item)
      .then(refresh)
      .finally(() => installing.delete(id));
    installing.set(id, p);
    return p;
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
        source: "pc",
        url: null,
        installed: true,
        access: "write",
        license: null,
      });
    }
    o.store.change((s) => {
      s.skills = [...s.skills.filter((k) => !found.some((f) => f.id === k.id)), ...found];
    });
    return found.length;
  }

  return { refresh, install, importLocal };
}
