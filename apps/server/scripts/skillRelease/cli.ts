import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { LibSkill } from "@cubespace/protocol";
import { itemHash, loadLibrary, type Published } from "../../src/library";
import { extractSafely, packageSpec, type PackageFile } from "./package";
import { decide, renderTable, verdictKey, type ReviewEntry } from "./review";
import { scanPackage } from "./scan";
import { syncText } from "./text";

type SelSkill = {
  id: string;
  name: string;
  selectionKind: "official" | "community";
  purpose: string;
  when: string;
  source: { repo: string; commit: string; path: string };
  rankings: { purposeGroup: string; rank: number; task: string }[];
} & Record<string, unknown>;
export type Selection = { skills: SelSkill[] } & Record<string, unknown>;
export type Replacement = {
  id: string;
  name: string;
  kind: "official" | "community";
  repo: string;
  commit: string;
  path: string;
  purposeGroup: string;
  task: string;
  purpose: string;
  when: string;
};
export type Replacements = Record<string, Replacement>;
export type Paths = { selection: string; library: string };
// 저장소 · 커밋의 원본을 풀어 둔 폴더를 돌려준다. 시험에서는 가짜로 바꾼다
// links는 묶음 안의 링크 경로(root 기준)로, 풀지 않았다
export type Fetched = { root: string; links: string[] };
export type Fetcher = (repo: string, commit: string, tmp: string) => Fetched;
const linkIn = (links: string[], dir: string): string | undefined =>
  links.find((l) => dir === "." || l === dir || l.startsWith(`${dir}/`));
export type Report = Record<string, number>;

const dirOf = (path: string): string => dirname(path);

export function publish(
  entries: ReviewEntry[],
  selection: Selection,
  replacements: Replacements,
  releases: LibSkill[],
  published: Published,
  ctx: { frames: unknown[]; skip?: ReadonlySet<string> },
): { releases: LibSkill[]; published: Published; selection: Selection; report: Report } {
  const have = new Set([...releases.map((s) => s.id), ...(ctx.skip ?? []), ...published.skills.map((s) => s.id)]);
  const outReleases = [...releases];
  const outPublished: Published = { ...published, skills: [...published.skills] };
  let outSelection: Selection = { ...selection, skills: [...selection.skills] };
  const report: Report = { 공개: 0 };
  const mismatch: string[] = [];
  const bump = (k: string) => (report[k] = (report[k] ?? 0) + 1);

  // 앞서 쓰기가 중간에 끊겨 릴리스에만 있는 id는 이력 줄을 채워 맞춘다
  const logged = new Set(published.skills.map((s) => s.id));
  for (const r of releases.filter((r) => !logged.has(r.id))) {
    const norm = loadLibrary({ frames: ctx.frames, skills: [r] }).skills[0]!;
    outPublished.skills.push({ id: r.id, history: [{ version: 1, hash: itemHash(norm) }] });
  }

  for (const e of entries) {
    const status = decide(e).status;
    if (have.has(e.id)) {
      bump("이미 공개");
    } else if (status === "공개") {
      const m = e.model!;
      const repl = e.replaces ? replacements[e.replaces] : undefined;
      const src = repl ?? outSelection.skills.find((s) => s.id === e.id);
      if (!src) throw new Error(`선정표에도 대체 파일에도 없는 스킬이에요: ${e.id}`);
      // 검증은 검토 기록의 커밋으로 하니, 선정표 메타데이터도 같은 커밋의 것이어야 한다
      const srcCommit = repl ? repl.commit : (src as SelSkill).source.commit;
      if (srcCommit !== e.commit) {
        mismatch.push(e.id);
        continue;
      }
      const rank0 = repl ? { purposeGroup: repl.purposeGroup, task: repl.task } : (src as SelSkill).rankings[0];
      const item: LibSkill = {
        id: e.id,
        name: src.name,
        desc: m.summary,
        ...(rank0 && { title: rank0.task, category: rank0.purposeGroup }),
        purpose: src.purpose,
        when: src.when,
        repo: e.repo,
        commit: e.commit,
        dir: e.dir,
        files: e.files,
        sha256: e.sha256,
        access: e.executables.length > 0 ? "write" : m.access,
        license: e.license!,
        version: 1,
      };
      const norm = loadLibrary({ frames: ctx.frames, skills: [item] }).skills[0]!;
      outReleases.push(item);
      outPublished.skills.push({ id: e.id, history: [{ version: 1, hash: itemHash(norm) }] });
      have.add(e.id);
      bump("공개");
    } else bump(status);
  }

  if (mismatch.length > 0) throw new Error(`선정표와 검토 기록의 커밋이 달라요: ${mismatch.join(", ")}`);

  // 대체 스킬이 공개돼 있으면 선정표에서 원래 스킬 자리를 넘긴다
  for (const e of entries) {
    const orig = e.replaces;
    const repl = orig ? replacements[orig] : undefined;
    if (!orig || !repl || !have.has(e.id)) continue;
    const i = outSelection.skills.findIndex((s) => s.id === orig);
    // 원래 자리가 이미 비워졌어도(앞서 빠짐) 나중에 공개된 대체는 선정표에 넣는다
    if (i < 0 && outSelection.skills.some((s) => s.id === repl.id)) continue;
    const old = outSelection.skills[i];
    const next: SelSkill = {
      id: repl.id,
      name: repl.name,
      selectionKind: repl.kind,
      purpose: repl.purpose,
      when: repl.when,
      source: { repo: repl.repo, commit: repl.commit, path: repl.path },
      rankings: [{ purposeGroup: repl.purposeGroup, rank: old?.rankings[0]?.rank ?? 1, task: repl.task }],
    };
    const skills = [...outSelection.skills];
    if (i < 0) skills.push(next);
    else if (skills.some((s) => s.id === repl.id)) skills.splice(i, 1);
    else skills[i] = next;
    outSelection = { ...outSelection, skills };
    bump("대체");
  }

  // 라이선스가 없는데 대체도 공개되지 못한 자리는 선정표에서 뺀다
  for (const e of entries) {
    if (decide(e).status === "라이선스 없음" && !(e.replacedBy && have.has(e.replacedBy))) {
      outSelection = { ...outSelection, skills: outSelection.skills.filter((s) => s.id !== e.id) };
      bump("비운 자리");
    }
  }
  // 머리 개수는 공개로 skills가 바뀐 뒤에 다시 셈한다
  const sk = outSelection.skills;
  outSelection = {
    ...outSelection,
    uniqueSkills: sk.length,
    officialSkills: sk.filter((s) => s.selectionKind === "official").length,
    communitySkills: sk.filter((s) => s.selectionKind === "community").length,
    purposeGroups: new Set(sk.flatMap((s) => s.rankings.map((r) => r.purposeGroup))).size,
  };
  return { releases: outReleases, published: outPublished, selection: outSelection, report };
}

// codeload는 인증 없이 받는다. 저장소 · 커밋 형식을 먼저 걸러 URL을 만든다
export const codeload: Fetcher = (repo, commit, tmp) => {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[0-9a-f]{40}$/.test(commit))
    throw new Error(`저장소 표기가 이상해요: ${repo}@${commit}`);
  const out = join(tmp, `${repo.replace("/", "__")}@${commit}`);
  const done = `${out}.done`;
  if (!existsSync(done)) {
    mkdirSync(out, { recursive: true });
    const tgz = `${out}.tgz`;
    execFileSync("curl", [
      "-fsSL",
      "--max-time",
      "300",
      "-o",
      tgz,
      `https://codeload.github.com/${repo}/tar.gz/${commit}`,
    ]);
    // 저장소 어딘가의 링크로 묶음 전체를 버리지 않는다. 스킬 폴더 안의 링크는 호출한 쪽이 막는다
    const links = extractSafely(tgz, out, { skipLinks: true }).map((l) => l.split("/").slice(1).join("/"));
    writeFileSync(`${out}.links`, JSON.stringify(links));
    writeFileSync(done, "");
  }
  const dirs = readdirSync(out).filter((n) => statSync(join(out, n)).isDirectory());
  if (dirs.length !== 1) throw new Error(`묶음 최상위 폴더가 하나가 아니에요: ${repo}@${commit}`);
  return { root: join(out, dirs[0]!), links: JSON.parse(readFileSync(`${out}.links`, "utf8")) as string[] };
};

const readJson = <T>(path: string, fallback?: T): T => {
  if (fallback !== undefined && !existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, "utf8")) as T;
};
const writeJson = (path: string, data: unknown) => writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
const reviewFile = (p: Paths) => join(p.library, "skill-review.json");
const writeReview = (p: Paths, entries: ReviewEntry[]) => {
  writeJson(reviewFile(p), entries);
  writeFileSync(join(p.library, "skill-review.md"), renderTable(entries));
};
const publishedIds = (p: Paths): Set<string> =>
  new Set([
    ...readJson<{ skills: { id: string }[] }>(join(p.library, "library.json")).skills.map((s) => s.id),
    ...readJson<{ id: string }[]>(join(p.library, "archive-releases.json")).map((s) => s.id),
  ]);

type Cand = {
  id: string;
  kind: "official" | "community";
  repo: string;
  commit: string;
  dir: string;
  replaces?: string;
};

export function runReview(paths: Paths, tmp: string, fetcher: Fetcher): ReviewEntry[] {
  const selection = readJson<Selection>(paths.selection);
  const replacements = readJson<Replacements>(join(paths.library, "skill-replacements.json"), {});
  const existing = readJson<ReviewEntry[]>(reviewFile(paths), []);
  const old = new Map(existing.map((e) => [e.id, e]));
  // 이미 공개된 스킬은 후보에서 빼되, 지난 검토 기록에 있던 것은 기록을 이어 가려고 남긴다
  const skip = new Set([...publishedIds(paths)].filter((id) => !old.has(id)));

  const cands: Cand[] = selection.skills
    .filter((s) => !skip.has(s.id))
    .map((s) => ({
      id: s.id,
      kind: s.selectionKind,
      repo: s.source.repo,
      commit: s.source.commit,
      dir: dirOf(s.source.path),
    }));
  for (const [orig, r] of Object.entries(replacements)) {
    if (skip.has(r.id) || cands.some((c) => c.id === r.id)) continue;
    cands.push({ id: r.id, kind: r.kind, repo: r.repo, commit: r.commit, dir: dirOf(r.path), replaces: orig });
  }

  const roots = new Map<string, Fetched | Error>();
  const rootOf = (c: Cand): Fetched | Error => {
    const key = `${c.repo}@${c.commit}`;
    if (!roots.has(key)) {
      try {
        roots.set(key, fetcher(c.repo, c.commit, tmp));
      } catch (e) {
        roots.set(key, e as Error);
      }
    }
    return roots.get(key)!;
  };

  const out: ReviewEntry[] = cands.map((c) => {
    const entry = reviewOne(c);
    // 사람이 적은 차단은 도구가 다시 셈하지 않으니 다시 검토해도 이어받는다
    const manualBlock = old.get(c.id)?.manualBlock;
    return manualBlock ? { ...entry, manualBlock } : entry;
  });
  function reviewOne(c: Cand): ReviewEntry {
    const base = { id: c.id, kind: c.kind, repo: c.repo, commit: c.commit, dir: c.dir };
    const replacedBy = replacements[c.id]?.id;
    const tags = { ...(replacedBy && { replacedBy }), ...(c.replaces && { replaces: c.replaces }) };
    const blocked = (why: string): ReviewEntry => ({
      ...base,
      files: [],
      sha256: "",
      license: null,
      executables: [],
      hits: [],
      model: null,
      blocked: why,
      ...tags,
    });
    const got = rootOf(c);
    if (got instanceof Error) return blocked(`내려받기 실패: ${got.message}`);
    const { root } = got;
    const link = linkIn(got.links, c.dir);
    if (link) return blocked(`심볼릭 링크: ${link}`);
    const spec = packageSpec(root, c.dir);
    if ("error" in spec) return blocked(spec.error);
    const texts: PackageFile[] = spec.files.map((f) => ({ path: f, text: readFileSync(join(root, c.dir, f), "utf8") }));
    const prev = old.get(c.id);
    const keep = prev && prev.sha256 === spec.sha256 ? prev : undefined;
    return {
      ...base,
      ...spec,
      hits: scanPackage(texts),
      model: keep?.model ?? null,
      ...tags,
      ...(keep?.founderApproval && { founderApproval: keep.founderApproval }),
    };
  }
  out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  writeReview(paths, out);
  return out;
}

export function runApprove(paths: Paths, ids: string[]): void {
  const entries = readJson<ReviewEntry[]>(reviewFile(paths));
  const targets = ids.map((id) => {
    const e = entries.find((x) => x.id === id);
    if (!e) throw new Error(`검토 기록에 없는 스킬이에요: ${id}`);
    const status = decide(e).status;
    if (status !== "승인 필요") throw new Error(`승인 필요가 아니에요(${status}): ${id}`);
    return e;
  });
  for (const e of targets) e.founderApproval = { sha256: e.sha256, verdicts: verdictKey(e) };
  writeReview(paths, entries);
}

export function runPublish(paths: Paths, tmp: string, fetcher: Fetcher): Report {
  const entries = readJson<ReviewEntry[]>(reviewFile(paths));
  const selection = readJson<Selection>(paths.selection);
  const replacements = readJson<Replacements>(join(paths.library, "skill-replacements.json"), {});
  const releases = readJson<LibSkill[]>(join(paths.library, "archive-releases.json"));
  const published = readJson<Published>(join(paths.library, "published.json"));
  const lib = readJson<{ frames: unknown[]; skills: { id: string }[] }>(join(paths.library, "library.json"));
  const skip = new Set(lib.skills.map((s) => s.id));

  const next = publish(entries, selection, replacements, releases, published, { frames: lib.frames, skip });

  // 파일을 쓰기 전에 새로 공개할 항목을 고정 커밋 원본에서 다시 계산해 기록과 맞춰 본다
  const had = new Set(releases.map((s) => s.id));
  const bad: string[] = [];
  // 검토 때의 내려받기 캐시는 바뀌었을 수 있어 읽지 않고, 항상 빈 새 폴더로 받는다
  mkdirSync(tmp, { recursive: true });
  const fresh = mkdtempSync(join(tmp, "publish-"));
  for (const item of next.releases.filter((s) => !had.has(s.id))) {
    try {
      const got = fetcher(item.repo, item.commit, fresh);
      const spec = linkIn(got.links, item.dir) ? { error: "링크" } : packageSpec(got.root, item.dir);
      // 승인표는 사람이 고치는 파일이라 해시뿐 아니라 license · 실행 파일도 원본에서 다시 확인한다
      if (
        "error" in spec ||
        spec.sha256 !== item.sha256 ||
        spec.files.join("\0") !== item.files.join("\0") ||
        spec.license !== item.license ||
        spec.executables.join("\0") !== (entries.find((e) => e.id === item.id)?.executables ?? []).join("\0")
      ) {
        bad.push(`${item.id}: 기록과 원본이 달라요`);
      }
    } catch (e) {
      bad.push(`${item.id}: ${(e as Error).message}`);
    }
  }
  if (bad.length > 0) throw new Error(`공개를 멈췄어요. 아무 파일도 쓰지 않았어요.\n${bad.join("\n")}`);

  // 임시 파일에 모두 쓴 뒤 바꿔, 쓰다 실패해도 원본이 반쯤 바뀌지 않게 한다
  const outs: [string, unknown][] = [
    [join(paths.library, "archive-releases.json"), next.releases],
    [join(paths.library, "published.json"), next.published],
    [paths.selection, next.selection],
  ];
  for (const [path, data] of outs) writeJson(`${path}.tmp`, data);
  for (const [path] of outs) renameSync(`${path}.tmp`, path);
  return next.report;
}

// 선정표의 기능 · 장점 · 한계를 공개 · 번들 항목에 옮기고, 바뀐 항목의 판을 올린다
export function runText(paths: Paths & { list: string }): string[] {
  const rel = join(paths.library, "archive-releases.json");
  const pubPath = join(paths.library, "published.json");
  const libPath = join(paths.library, "library.json");
  const lib = readJson<{ frames: unknown[]; skills: LibSkill[] } & Record<string, unknown>>(libPath);
  const next = syncText({
    selection: readJson<{ skills: ({ id: string } & Pick<LibSkill, "features" | "strengths" | "limitations">)[] }>(
      paths.selection,
    ),
    releases: readJson<LibSkill[]>(rel),
    bundled: lib.skills,
    list: readJson<Omit<LibSkill, "version">[]>(paths.list),
    published: readJson<Published>(pubPath),
    frames: lib.frames,
  });
  const outs: [string, unknown][] = [
    [rel, next.releases],
    [pubPath, next.published],
    [libPath, { ...lib, skills: next.bundled }],
    [paths.list, next.list],
  ];
  for (const [path, data] of outs) writeJson(`${path}.tmp`, data);
  for (const [path] of outs) renameSync(`${path}.tmp`, path);
  return next.changed;
}

export function parseArgs(argv: string[]): { cmd: string | undefined; tmp: string | undefined; ids: string[] } {
  const [cmd, ...rest] = argv;
  const ti = rest.indexOf("--tmp");
  const tmp = ti >= 0 ? rest[ti + 1] : undefined;
  // --tmp가 없을 때 ti+1이 0이 되어 첫 id를 버리지 않게 한다
  const ids = ti >= 0 ? rest.filter((_, i) => i !== ti && i !== ti + 1) : rest;
  if (cmd === "approve" && ids.length === 0) throw new Error("승인할 스킬 id를 적어 주세요");
  return { cmd, tmp, ids };
}

function main(argv: string[]): void {
  const { cmd, tmp, ids } = parseArgs(argv);
  const paths: Paths = {
    library: fileURLToPath(new URL("../library/", import.meta.url)),
    selection: fileURLToPath(new URL("../../../docs/skill-archive-selection.json", import.meta.url)),
  };
  if (cmd === "review") {
    const rows = runReview(paths, tmp ?? join(tmpdir(), "skill-release"), codeload);
    const counts: Report = {};
    for (const e of rows) counts[decide(e).status] = (counts[decide(e).status] ?? 0) + 1;
    console.log(JSON.stringify({ 항목: rows.length, ...counts }));
  } else if (cmd === "approve") {
    runApprove(paths, ids);
  } else if (cmd === "publish") {
    console.log(JSON.stringify(runPublish(paths, tmp ?? join(tmpdir(), "skill-release"), codeload)));
  } else if (cmd === "text") {
    const list = fileURLToPath(new URL("../../core/src/skills/list.json", import.meta.url));
    console.log(JSON.stringify(runText({ ...paths, list })));
  } else throw new Error("사용법: review [--tmp 폴더] | approve <id…> | publish [--tmp 폴더] | text");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
