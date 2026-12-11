import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LibSkill } from "@cubespace/protocol";
import { afterAll, describe, expect, it } from "vitest";
import { readLibraryFile } from "../helpers";
import { itemHash, loadLibrary, type Published } from "../../src/library";
import { packageSpec } from "../../scripts/skillRelease/package";
import { decide, verdictKey, type ModelReview, type ReviewEntry } from "../../scripts/skillRelease/review";
import {
  publish,
  runApprove,
  runPublish,
  runReview,
  type Fetcher,
  type Paths,
  type Replacements,
  type Selection,
} from "../../scripts/skillRelease/cli";

const made: string[] = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const C1 = "a".repeat(40);
const C2 = "b".repeat(40);
const H = "f".repeat(64);
const frames = (readLibraryFile("library.json") as { frames: unknown[] }).frames;

const model = (over: Partial<ModelReview> = {}): ModelReview => ({
  packageSha256: H,
  credential: "ok",
  exfiltration: "ok",
  remoteExec: "ok",
  injection: "ok",
  summary: "검토 요약",
  access: "read",
  ...over,
});
const entry = (id: string, over: Partial<ReviewEntry> = {}): ReviewEntry => ({
  id,
  kind: "official",
  repo: "o/r",
  commit: C1,
  dir: `skills/${id}`,
  files: ["SKILL.md"],
  sha256: H,
  license: "MIT",
  executables: [],
  hits: [],
  model: model(),
  ...over,
});
const sel = (id: string): Selection["skills"][number] => ({
  id,
  name: id,
  selectionKind: "official",
  purpose: `${id} 목적`,
  when: "문서를 고칠 때",
  source: { repo: "o/r", commit: C1, path: `skills/${id}/SKILL.md` },
  rankings: [{ purposeGroup: "그룹A", rank: 1, task: `${id} 작업` }],
});
const replacements: Replacements = {
  nolic: {
    id: "repl",
    name: "repl",
    kind: "official",
    repo: "o/r2",
    commit: C2,
    path: "skills/repl/SKILL.md",
    purposeGroup: "그룹B",
    task: "대체 작업",
    purpose: "대체 목적",
    when: "대체를 쓸 때",
  },
};
const emptyPublished: Published = { frames: [], skills: [] };
const old: LibSkill = {
  id: "old",
  name: "old",
  desc: "d",
  repo: "o/r",
  commit: C1,
  dir: "x",
  files: ["SKILL.md"],
  sha256: H,
  access: "read",
  license: "MIT",
  version: 1,
};

function sample() {
  const entries = [
    entry("pub"),
    entry("need", { model: model({ credential: "주의" }) }),
    entry("old"),
    entry("nolic", { license: null, replacedBy: "repl" }),
    entry("repl", {
      repo: "o/r2",
      commit: C2,
      dir: "skills/repl",
      replaces: "nolic",
      model: model({ access: "write" }),
    }),
  ];
  const selection: Selection = { skills: ["a", "pub", "need", "old", "nolic", "z"].map(sel) };
  return { entries, selection };
}

describe("publish", () => {
  it("공개 뒤 선정표 머리 개수를 다시 셈한다", () => {
    const { entries, selection } = sample();
    const stale = { ...selection, uniqueSkills: 99, officialSkills: 99, communitySkills: 99, purposeGroups: 99 };
    const r = publish(entries, stale, replacements, [old], emptyPublished, { frames });
    const skills = r.selection.skills;
    expect(r.selection).toMatchObject({
      uniqueSkills: skills.length,
      officialSkills: skills.filter((s) => s.selectionKind === "official").length,
      communitySkills: skills.filter((s) => s.selectionKind === "community").length,
      purposeGroups: new Set(skills.flatMap((s) => s.rankings.map((x) => x.purposeGroup))).size,
    });
    expect(r.selection.uniqueSkills).toBe(6);
    expect(r.selection.purposeGroups).toBe(2); // 그룹A, 대체의 그룹B
  });

  it("공개 항목만 만들고 이력과 선정표를 갱신한다", () => {
    const { entries, selection } = sample();
    const r = publish(entries, selection, replacements, [old], emptyPublished, { frames });
    expect(r.releases.map((s) => s.id)).toEqual(["old", "pub", "repl"]);
    const pub = r.releases[1]!;
    expect(pub).toMatchObject({
      title: "pub 작업",
      category: "그룹A",
      when: "문서를 고칠 때",
      desc: "검토 요약",
      access: "read",
      version: 1,
    });
    const repl = r.releases[2]!;
    expect(repl).toMatchObject({
      title: "대체 작업",
      category: "그룹B",
      when: "대체를 쓸 때",
      purpose: "대체 목적",
      access: "write",
    });
    // 새 항목이 서버 라이브러리 검증을 통과한다
    const lib = loadLibrary({ frames, skills: r.releases });
    const norm = lib.skills.find((s) => s.id === "pub")!;
    expect(r.published.skills.find((x) => x.id === "pub")).toEqual({
      id: "pub",
      history: [{ version: 1, hash: itemHash(norm) }],
    });
    expect(r.published.skills.map((x) => x.id)).toEqual(["old", "pub", "repl"]);
    expect(r.selection.skills.map((s) => s.id)).toEqual(["a", "pub", "need", "old", "repl", "z"]);
    expect(r.report).toMatchObject({ 공개: 2, "승인 필요": 1, "이미 공개": 1, "라이선스 없음": 1, 대체: 1 });
  });

  it("실행 파일이 있으면 write로 강제한다", () => {
    const { selection } = sample();
    const r = publish([entry("pub", { executables: ["a.py"] })], selection, replacements, [], emptyPublished, {
      frames,
    });
    expect(r.releases[0]!.access).toBe("write");
  });

  it("라이선스가 없고 대체도 없는 자리는 선정표에서 뺀다", () => {
    const sl = ["a", "gone", "z"].map(sel);
    const r = publish([entry("gone", { license: null })], { skills: sl }, replacements, [], emptyPublished, { frames });
    expect(r.selection.skills.map((s) => s.id)).toEqual(["a", "z"]);
    expect(r.report["비운 자리"]).toBe(1);
  });

  it("두 번 돌려도 같은 결과", () => {
    const { entries, selection } = sample();
    const a = publish(entries, selection, replacements, [old], emptyPublished, { frames });
    const b = publish(entries, a.selection, replacements, a.releases, a.published, { frames });
    expect(b.releases).toEqual(a.releases);
    expect(b.published).toEqual(a.published);
    expect(b.selection).toEqual(a.selection);
    expect(b.report["공개"]).toBe(0);
  });

  it("자리를 비운 뒤 나중에 공개한 대체 스킬도 선정표에 넣는다", () => {
    const nolic = entry("nolic", { license: null, replacedBy: "repl" });
    const repl = (over: Partial<ReviewEntry>) =>
      entry("repl", { repo: "o/r2", commit: C2, dir: "skills/repl", replaces: "nolic", ...over });
    const selection: Selection = { skills: ["a", "nolic", "z"].map(sel) };
    // 첫 번째: 대체가 아직 검토 전이라 원래 자리만 비운다
    const a = publish([nolic, repl({ model: null })], selection, replacements, [], emptyPublished, { frames });
    expect(a.selection.skills.map((s) => s.id)).toEqual(["a", "z"]);
    // 두 번째: 대체가 승인돼 공개되면 선정표에 들어간다
    const b = publish([nolic, repl({})], a.selection, replacements, a.releases, a.published, { frames });
    expect(b.releases.map((s) => s.id)).toEqual(["repl"]);
    const added = b.selection.skills.find((s) => s.id === "repl");
    expect(added).toMatchObject({
      purpose: "대체 목적",
      when: "대체를 쓸 때",
      rankings: [{ purposeGroup: "그룹B", task: "대체 작업" }],
    });
    expect(b.selection.uniqueSkills).toBe(3);
    // 세 번째: 다시 돌려도 중복되지 않는다
    const c = publish([nolic, repl({})], b.selection, replacements, b.releases, b.published, { frames });
    expect(c.selection).toEqual(b.selection);
  });

  it("릴리스에는 있고 published.json에 없는 id는 이력 줄을 채운다", () => {
    const { selection } = sample();
    const r = publish([], selection, replacements, [old], emptyPublished, { frames });
    const norm = loadLibrary({ frames, skills: [old] }).skills[0]!;
    expect(r.published.skills).toEqual([{ id: "old", history: [{ version: 1, hash: itemHash(norm) }] }]);
    const again = publish([], selection, replacements, r.releases, r.published, { frames });
    expect(again.published).toEqual(r.published);
  });

  it("library.json에 있는 id(skip)는 건너뛴다", () => {
    const { selection } = sample();
    const r = publish([entry("pub")], selection, replacements, [], emptyPublished, { frames, skip: new Set(["pub"]) });
    expect(r.releases).toEqual([]);
  });
});

// 견본 저장소 폴더를 만들어 주는 가짜 내려받기
function setup() {
  const base = mkdtempSync(join(tmpdir(), "skill-release-"));
  made.push(base);
  const repoRoot = join(base, "repo");
  mkdirSync(join(repoRoot, "skills/pub"), { recursive: true });
  mkdirSync(join(repoRoot, "skills/nolic"), { recursive: true });
  writeFileSync(join(repoRoot, "LICENSE"), "Permission is hereby granted, free of charge, to any person");
  writeFileSync(join(repoRoot, "skills/pub/SKILL.md"), "# pub\n");
  writeFileSync(join(repoRoot, "skills/nolic/SKILL.md"), "# nolic\n");
  const lib = join(base, "library");
  mkdirSync(lib);
  writeFileSync(join(lib, "library.json"), JSON.stringify({ frames, skills: [] }));
  writeFileSync(join(lib, "archive-releases.json"), "[]");
  writeFileSync(join(lib, "published.json"), JSON.stringify(emptyPublished));
  const selection: Selection = { skills: [sel("pub"), sel("nolic")] };
  writeFileSync(join(base, "selection.json"), JSON.stringify(selection));
  const paths: Paths = { selection: join(base, "selection.json"), library: lib };
  const calls: string[] = [];
  const links: string[] = [];
  const fetcher: Fetcher = (repo, commit) => {
    calls.push(`${repo}@${commit}`);
    return { root: repoRoot, links };
  };
  return { base, repoRoot, lib, paths, fetcher, calls, links };
}
const read = (p: string): unknown => JSON.parse(readFileSync(p, "utf8"));

describe("CLI", () => {
  it("review는 저장소 묶음을 한 번만 받고 승인표를 쓴다", () => {
    const s = setup();
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    expect(s.calls).toEqual([`o/r@${C1}`]);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    expect(rows.map((r) => [r.id, r.license])).toEqual([
      ["nolic", "MIT"],
      ["pub", "MIT"],
    ]);
    expect(readFileSync(join(s.lib, "skill-review.md"), "utf8")).toContain("| pub |");
  });

  it("스킬 폴더 안의 링크는 공개 불가, 밖의 링크는 상관없다", () => {
    const s = setup();
    s.links.push("other/dir/link", "skills/nolic/ref");
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    expect(rows.find((r) => r.id === "pub")!.blocked).toBeUndefined();
    expect(rows.find((r) => r.id === "nolic")!.blocked).toContain("skills/nolic/ref");
  });

  it("review는 기존 model을 해시가 같을 때만 이어받는다", () => {
    const s = setup();
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    const pub = rows.find((r) => r.id === "pub")!;
    const nolic = rows.find((r) => r.id === "nolic")!;
    pub.model = model({ packageSha256: pub.sha256 });
    nolic.model = model({ packageSha256: "옛 해시" });
    nolic.sha256 = "옛 해시";
    writeFileSync(join(s.lib, "skill-review.json"), JSON.stringify(rows));
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const again = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    expect(again.find((r) => r.id === "pub")!.model).not.toBeNull();
    expect(again.find((r) => r.id === "nolic")!.model).toBeNull();
  });

  it("review를 다시 돌려도 수동 차단은 풀리지 않는다", () => {
    const s = setup();
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    const pub = rows.find((r) => r.id === "pub")!;
    pub.model = model({ packageSha256: pub.sha256 });
    pub.manualBlock = "DB 원문 불일치";
    writeFileSync(join(s.lib, "skill-review.json"), JSON.stringify(rows));
    const again = runReview(s.paths, join(s.base, "tmp"), s.fetcher).find((r) => r.id === "pub")!;
    expect(again.manualBlock).toBe("DB 원문 불일치");
    expect(decide(again).status).toBe("공개 불가");
  });

  it("approve는 승인 필요 항목에만 적는다", () => {
    const s = setup();
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    const pub = rows.find((r) => r.id === "pub")!;
    pub.model = model({ packageSha256: pub.sha256, credential: "주의" });
    writeFileSync(join(s.lib, "skill-review.json"), JSON.stringify(rows));
    expect(() => runApprove(s.paths, ["nolic"])).toThrow();
    runApprove(s.paths, ["pub"]);
    const after = (read(join(s.lib, "skill-review.json")) as ReviewEntry[]).find((r) => r.id === "pub")!;
    expect(after.founderApproval).toEqual({ sha256: pub.sha256, verdicts: verdictKey(after) });
  });

  it("publish는 원본이 기록과 다르면 아무 파일도 쓰지 않는다", () => {
    const s = setup();
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    for (const r of rows) r.model = model({ packageSha256: r.sha256 });
    writeFileSync(join(s.lib, "skill-review.json"), JSON.stringify(rows));
    // 검토 뒤 원본이 바뀐 상황
    writeFileSync(join(s.repoRoot, "skills/pub/SKILL.md"), "# 바뀐 pub\n");
    const files = [join(s.lib, "archive-releases.json"), join(s.lib, "published.json"), s.paths.selection];
    const before = files.map((f) => readFileSync(f, "utf8"));
    expect(() => runPublish(s.paths, join(s.base, "tmp"), s.fetcher)).toThrow(/pub/);
    expect(files.map((f) => readFileSync(f, "utf8"))).toEqual(before);
  });

  it("publish는 검토 때의 내려받기 캐시를 읽지 않고 새 폴더로 받는다", () => {
    const s = setup();
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    for (const r of rows) r.model = model({ packageSha256: r.sha256 });
    writeFileSync(join(s.lib, "skill-review.json"), JSON.stringify(rows));
    // 검토 캐시 폴더에 바뀐 원문과 .done이 남아 있는 상황
    const cache = join(s.base, "cache");
    mkdirSync(join(cache, "skills/pub"), { recursive: true });
    mkdirSync(join(cache, "skills/nolic"), { recursive: true });
    writeFileSync(join(cache, "LICENSE"), "Permission is hereby granted, free of charge, to any person");
    writeFileSync(join(cache, "skills/pub/SKILL.md"), "# 바뀐 pub\n");
    writeFileSync(join(cache, "skills/nolic/SKILL.md"), "# nolic\n");
    writeFileSync(join(cache, "x.done"), "");
    const dirs: string[] = [];
    const cached: Fetcher = (_repo, _commit, tmp) => {
      dirs.push(tmp);
      return { root: existsSync(join(tmp, "x.done")) ? cache : s.repoRoot, links: [] };
    };
    const first = runPublish(s.paths, cache, cached);
    expect(first["공개"]).toBe(2);
    expect(dirs.length).toBeGreaterThan(0);
    for (const d of dirs) expect(d).not.toBe(cache);
  });

  it("publish는 선정표와 검토 기록의 커밋이 다르면 아무 파일도 쓰지 않는다", () => {
    const s = setup();
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    for (const r of rows) r.model = model({ packageSha256: r.sha256 });
    writeFileSync(join(s.lib, "skill-review.json"), JSON.stringify(rows));
    const selection = read(s.paths.selection) as Selection;
    selection.skills.find((x) => x.id === "pub")!.source.commit = C2;
    writeFileSync(s.paths.selection, JSON.stringify(selection));
    const files = [join(s.lib, "archive-releases.json"), join(s.lib, "published.json"), s.paths.selection];
    const before = files.map((f) => readFileSync(f, "utf8"));
    expect(() => runPublish(s.paths, join(s.base, "tmp"), s.fetcher)).toThrow(/pub/);
    expect(files.map((f) => readFileSync(f, "utf8"))).toEqual(before);
  });

  it("publish는 임시 파일을 못 쓰면 세 파일 모두 그대로 둔다", () => {
    const s = setup();
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    for (const r of rows) r.model = model({ packageSha256: r.sha256 });
    writeFileSync(join(s.lib, "skill-review.json"), JSON.stringify(rows));
    // 선정표의 임시 파일 자리를 폴더로 막아 쓰기를 실패시킨다
    mkdirSync(`${s.paths.selection}.tmp`);
    const files = [join(s.lib, "archive-releases.json"), join(s.lib, "published.json"), s.paths.selection];
    const before = files.map((f) => readFileSync(f, "utf8"));
    expect(() => runPublish(s.paths, join(s.base, "tmp"), s.fetcher)).toThrow();
    expect(files.map((f) => readFileSync(f, "utf8"))).toEqual(before);
  });

  it("publish가 성공하면 세 파일을 쓰고 다시 돌려도 같다", () => {
    const s = setup();
    runReview(s.paths, join(s.base, "tmp"), s.fetcher);
    const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
    for (const r of rows) r.model = model({ packageSha256: r.sha256 });
    writeFileSync(join(s.lib, "skill-review.json"), JSON.stringify(rows));
    expect(packageSpec(s.repoRoot, "skills/pub")).toMatchObject({ sha256: rows.find((r) => r.id === "pub")!.sha256 });
    const first = runPublish(s.paths, join(s.base, "tmp"), s.fetcher);
    expect(first["공개"]).toBe(2);
    const rel = read(join(s.lib, "archive-releases.json")) as LibSkill[];
    expect(rel.map((x) => x.id)).toEqual(["nolic", "pub"]);
    const second = runPublish(s.paths, join(s.base, "tmp"), s.fetcher);
    expect(second["공개"]).toBe(0);
    expect(read(join(s.lib, "archive-releases.json"))).toEqual(rel);
    expect((read(join(s.lib, "published.json")) as Published).skills).toHaveLength(2);
  });

  it("publish는 기록의 license · executables가 원본과 다르면 멈춘다", () => {
    for (const forge of [(r: ReviewEntry) => (r.license = "Apache-2.0"), (r: ReviewEntry) => (r.executables = [])]) {
      const s = setup();
      writeFileSync(join(s.repoRoot, "skills/pub/run.py"), "print(1)\n");
      runReview(s.paths, join(s.base, "tmp"), s.fetcher);
      const rows = read(join(s.lib, "skill-review.json")) as ReviewEntry[];
      for (const r of rows) r.model = model({ packageSha256: r.sha256 });
      const pub = rows.find((r) => r.id === "pub")!;
      expect(pub.executables).toEqual(["run.py"]);
      forge(pub);
      writeFileSync(join(s.lib, "skill-review.json"), JSON.stringify(rows));
      const before = readFileSync(join(s.lib, "archive-releases.json"), "utf8");
      expect(() => runPublish(s.paths, join(s.base, "tmp"), s.fetcher)).toThrow(/pub/);
      expect(readFileSync(join(s.lib, "archive-releases.json"), "utf8")).toBe(before);
    }
  });
});
