// 스킬 목록(src/skills/list.json)을 만든다.
// 쓰는 법: node build-skill-list.mjs <catalog/items/skill 폴더> > ../src/skills/list.json
// (Node 22에서 프록시를 거치려면 NODE_USE_ENV_PROXY=1)
// 항목마다 고정 커밋의 파일을 받아 sha256을 다시 셈하고, 하나라도 항목의 sha256과 다르면 아무것도 쓰지 않고 exit 1로 끝난다.
// 받은 글은 읽고 해시만 셈한다. 실행하거나 해석하지 않는다.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const TEXT_EXT = /\.(md|txt)$/i;
const LICENSE_FILE = /^LICEN[CS]E(\.(txt|md))?$/i;
const dirArg = process.argv[2];
if (!dirArg) {
  console.error("쓰는 법: build-skill-list.mjs <항목 폴더>");
  process.exit(2);
}

const skillHash = (files) =>
  createHash("sha256")
    .update(files.map((f) => `${f.path}\0${f.text}`).join("\0"))
    .digest("hex");
const rawUrl = (repo, commit, dir, path) =>
  `https://raw.githubusercontent.com/${repo}/${commit}/${[...dir.split("/"), ...path.split("/")].map(encodeURIComponent).join("/")}`;

async function get(url, json) {
  const r = await fetch(url, {
    headers: { "User-Agent": "skill-list-builder", Accept: json ? "application/vnd.github+json" : "*/*" },
  });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return json ? r.json() : r.text();
}

const trees = new Map(); // repo@commit → 파일 목록(git tree 순서)
async function treeOf(repo, commit) {
  const key = `${repo}@${commit}`;
  if (!trees.has(key)) {
    trees.set(
      key,
      (async () => {
        const c = await get(`https://api.github.com/repos/${repo}/commits/${commit}`, true);
        const t = await get(`https://api.github.com/repos/${repo}/git/trees/${c.commit.tree.sha}?recursive=1`, true);
        if (t.truncated) throw new Error(`tree가 잘렸음 ${key}`);
        return t.tree.filter((e) => e.type === "blob").map((e) => e.path);
      })(),
    );
  }
  return trees.get(key);
}

const names = readdirSync(dirArg)
  .filter((n) => n.endsWith(".json"))
  .sort();
const out = [];
const bad = [];
for (const n of names) {
  const it = JSON.parse(readFileSync(join(dirArg, n), "utf8"));
  const m = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/tree\/([0-9a-f]{40})\/(.+)$/.exec(it.source);
  if (!m) {
    bad.push(it.id);
    continue;
  }
  const [, repo, commit, dir] = m;
  const all = await treeOf(repo, commit);
  const files = all
    .filter((p) => p.startsWith(`${dir}/`))
    .map((p) => p.slice(dir.length + 1))
    .filter((p) => TEXT_EXT.test(p) && !LICENSE_FILE.test(p.split("/").pop()));
  const texts = [];
  for (const path of files) texts.push({ path, text: await get(rawUrl(repo, commit, dir, path), false) });
  const sha256 = skillHash(texts);
  if (sha256 !== it.sha256) {
    bad.push(it.id);
    continue;
  }
  out.push({
    id: it.id,
    name: it.name,
    desc: it.review.summary,
    repo,
    commit,
    dir,
    files,
    sha256,
    access: it.rw === "R" ? "read" : "write",
    license: it.license,
  });
}
console.error(`${names.length}개 가운데 ${out.length}개 해시가 맞음`);
if (bad.length) {
  console.error(`맞지 않는 항목: ${bad.join(", ")}`);
  process.exit(1);
}
process.stdout.write(JSON.stringify(out, null, 2) + "\n");
