import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Library, LibSkill } from "@cubespace/protocol";
import { DEFAULT_LIBRARY } from "../src/library";
import { catalogSkill } from "../src/skills/catalog";
import { createSkills, rawUrl, skillHash, VERSIONS_FILE } from "../src/skills";
import { createStore } from "../src/store";

const FILES = [
  { path: "SKILL.md", text: "본문" },
  { path: "ref/x.md", text: "참고" },
];
const item: LibSkill = {
  id: "t-good",
  name: "good",
  desc: "설명",
  repo: "o/r",
  commit: "abc",
  dir: "skills/good",
  files: FILES.map((f) => f.path),
  sha256: skillHash(FILES),
  access: "read",
  license: "MIT",
  version: 1,
};
const bad: LibSkill = { ...item, id: "t-bad", sha256: "0".repeat(64) };

let lib: Library;
let dir: string;
let home: string;
let fetched: string[];
let fetchText: (url: string) => Promise<string>;
const store = () => createStore();

function make(st = store()) {
  const skills = createSkills({
    dataDir: dir,
    home,
    fetchText: (u) => (fetched.push(u), fetchText(u)),
    store: st,
    library: () => lib,
  });
  skills.refresh();
  return { skills, st };
}
const skill = (st: ReturnType<typeof store>, id: string) => st.get().skills.find((k) => k.id === id)!;
const body = (u: string) => FILES.find((f) => u.endsWith(`/${f.path}`))!.text;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "skills-data-"));
  home = mkdtempSync(join(tmpdir(), "skills-home-"));
  fetched = [];
  fetchText = (u) => Promise.resolve(body(u));
  lib = { version: "t", frames: [], skills: [item, bad] };
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

it("해시는 경로와 글을 NUL로 이어 셈한다", () => {
  expect(
    skillHash([
      { path: "SKILL.md", text: "a" },
      { path: "ref/x.md", text: "b" },
    ]),
  ).toBe(createHash("sha256").update("SKILL.md\0a\0ref/x.md\0b").digest("hex"));
});

it("주소는 마디마다 인코딩한다", () => {
  expect(rawUrl({ ...item, repo: "o/r", commit: "abc", dir: "skills/a b" }, "ref/x#1.md")).toBe(
    "https://raw.githubusercontent.com/o/r/abc/skills/a%20b/ref/x%231.md",
  );
});

it("묶음 목록에 회사별·독립 제작자의 스킬과 견본 프리셋의 스킬이 들어 있다", () => {
  lib = DEFAULT_LIBRARY;
  const real = lib.skills;
  expect(real).toHaveLength(16);
  expect(real.map((entry) => entry.repo)).toEqual(
    expect.arrayContaining(["openai/skills", "obsidianmd/obsidian-skills", "phuryn/pm-skills"]),
  );
  const { st } = make();
  for (const entry of real) {
    const archived = skill(st, entry.id);
    expect(archived.title?.trim()).toBeTruthy();
    expect(archived.category?.trim()).toBeTruthy();
    expect(archived.purpose?.trim()).toBeTruthy();
    expect(archived.example?.trim()).toBeTruthy();
  }
  const ids = real.map((x) => x.id);
  expect(ids).toContain("anthropics-skills-frontend-design");
  expect(ids).toContain("anthropics-skills-theme-factory");
});

it("목록 스킬은 받지 않음으로 스냅샷에 오르고 출처 주소를 가진다", () => {
  const { st } = make();
  expect(skill(st, item.id)).toMatchObject({
    name: "good",
    desc: "설명",
    source: "list",
    installed: false,
    access: "read",
    license: "MIT",
    url: "https://github.com/o/r/tree/abc/skills/good",
  });
});

it("받으면 폴더에 두고 받음으로 보인다", async () => {
  const { skills, st } = make();
  await skills.install(item.id);
  expect(readFileSync(join(dir, "skills", item.id, "SKILL.md"), "utf8")).toBe("본문");
  expect(readFileSync(join(dir, "skills", item.id, "ref", "x.md"), "utf8")).toBe("참고");
  expect(skill(st, item.id).installed).toBe(true);
  expect(readdirSync(join(dir, "skills")).sort()).toEqual([VERSIONS_FILE, item.id]); // 임시 폴더가 남지 않는다
});

it("해시가 다르면 버리고 알린다", async () => {
  const { skills, st } = make();
  await expect(skills.install(bad.id)).rejects.toThrow("받은 파일이 목록과 달라요");
  expect(existsSync(join(dir, "skills", bad.id))).toBe(false);
  expect(existsSync(join(dir, "skills", `.tmp-${bad.id}`))).toBe(false);
  expect(skill(st, bad.id).installed).toBe(false);
});

it("받지 못하면 알리고 받지 않음으로 남는다", async () => {
  fetchText = () => Promise.reject(new Error("503"));
  const { skills, st } = make();
  await expect(skills.install(item.id)).rejects.toThrow("지금은 받을 수 없어요");
  expect(skill(st, item.id).installed).toBe(false);
  expect(existsSync(join(dir, "skills", item.id))).toBe(false);
});

it("둘째 파일에서 끊겨도 반쯤 쓴 폴더가 남지 않는다", async () => {
  fetchText = (u) => (u.endsWith("/x.md") ? Promise.reject(new Error("끊김")) : Promise.resolve(body(u)));
  const { skills, st } = make();
  await expect(skills.install(item.id)).rejects.toThrow("지금은 받을 수 없어요");
  expect(existsSync(join(dir, "skills", item.id))).toBe(false);
  expect(existsSync(join(dir, "skills", `.tmp-${item.id}`))).toBe(false);
  expect(skill(st, item.id).installed).toBe(false);
});

it("받는 중에 또 부르면 한 번만 받는다", async () => {
  const { skills } = make();
  await Promise.all([skills.install(item.id), skills.install(item.id)]);
  expect(fetched.filter((u) => u.endsWith("/SKILL.md"))).toHaveLength(1);
});

it("이미 받은 스킬은 다시 받지 않는다", async () => {
  const { skills } = make();
  await skills.install(item.id);
  await skills.install(item.id);
  expect(fetched.filter((u) => u.endsWith("/SKILL.md"))).toHaveLength(1);
});

it("받다가 실패한 뒤에는 다시 받을 수 있다", async () => {
  fetchText = () => Promise.reject(new Error("503"));
  const { skills, st } = make();
  await expect(skills.install(item.id)).rejects.toThrow();
  fetchText = (u) => Promise.resolve(body(u));
  await skills.install(item.id);
  expect(skill(st, item.id).installed).toBe(true);
});

it("목록에 없는 id는 거절한다", async () => {
  const { skills } = make();
  await expect(skills.install("x")).rejects.toThrow("목록에 없는 스킬이에요");
});

it.each([
  ["../x.md가 든 목록", { files: ["SKILL.md", "../x.md"] }],
  ["/etc/x.md가 든 목록", { files: ["SKILL.md", "/etc/x.md"] }],
  ["역슬래시가 든 목록", { files: ["SKILL.md", "a\\b.md"] }],
  ["빈 경로가 든 목록", { files: ["SKILL.md", ""] }],
  ["/가 든 id", { id: "t/evil" }],
  ["..인 id", { id: ".." }],
])("%s는 받지도 쓰지도 않고 거절한다", async (_, more) => {
  const evil: LibSkill = { ...item, id: "t-evil", ...more };
  evil.sha256 = skillHash(evil.files.map((path) => ({ path, text: "글" }))); // 해시는 맞아도
  fetchText = () => Promise.resolve("글");
  lib.skills.push(evil);
  try {
    const { skills } = make();
    await expect(skills.install(evil.id)).rejects.toThrow("파일 경로가 잘못된 스킬이에요");
    expect(fetched).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  } finally {
    lib.skills.pop();
  }
});

it("45초 안에 끝나지 않으면 거절하고 폴더를 남기지 않는다", async () => {
  vi.useFakeTimers();
  fetchText = () => new Promise<string>(() => {}); // 끝나지 않는다
  const { skills, st } = make();
  const p = skills.install(item.id);
  const rejected = expect(p).rejects.toThrow("지금은 받을 수 없어요");
  await vi.advanceTimersByTimeAsync(44_999);
  expect(existsSync(join(dir, "skills", item.id))).toBe(false);
  await vi.advanceTimersByTimeAsync(2);
  await rejected;
  expect(existsSync(join(dir, "skills", item.id))).toBe(false);
  expect(existsSync(join(dir, "skills", `.tmp-${item.id}`))).toBe(false);
  expect(skill(st, item.id).installed).toBe(false);
});

it("45초가 지난 뒤 늦게 도착한 글은 쓰지 않는다", async () => {
  vi.useFakeTimers();
  let late: (t: string) => void = () => {};
  fetchText = () => new Promise<string>((r) => (late = r));
  const { skills } = make();
  const rejected = expect(skills.install(item.id)).rejects.toThrow("지금은 받을 수 없어요");
  await vi.advanceTimersByTimeAsync(45_001);
  await rejected;
  late("본문");
  await vi.advanceTimersByTimeAsync(10);
  expect(fetched).toHaveLength(2); // 동시에 받던 둘뿐, 시간이 지난 뒤 더 받으러 가지 않는다
  expect(existsSync(join(dir, "skills", item.id))).toBe(false);
});

function bigItem(n: number, id = "t-big"): { it: LibSkill; files: { path: string; text: string }[] } {
  const files = Array.from({ length: n }, (_, i) => ({ path: `f/${i}.md`, text: `글 ${i}` }));
  return { it: { ...item, id, files: files.map((f) => f.path), sha256: skillHash(files) }, files };
}

it("응답 순서가 뒤바뀌어도 해시는 목록 순서로 셈한다", async () => {
  const { it: big, files } = bigItem(20);
  lib.skills.push(big);
  vi.useFakeTimers();
  fetchText = (u) => {
    const i = Number(/f\/(\d+)\.md/.exec(u)![1]);
    return new Promise((r) => setTimeout(() => r(files[i]!.text), (20 - i) * 10));
  };
  const { skills } = make();
  const p = skills.install(big.id);
  await vi.advanceTimersByTimeAsync(5_000);
  await p;
  expect(readFileSync(join(dir, "skills", big.id, "f", "19.md"), "utf8")).toBe("글 19");
});

it("동시에 받는 파일은 8개를 넘지 않는다", async () => {
  const { it: big, files } = bigItem(40);
  lib.skills.push(big);
  let running = 0;
  let peak = 0;
  fetchText = async (u) => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((r) => setImmediate(r));
    running--;
    return files[Number(/f\/(\d+)\.md/.exec(u)![1])]!.text;
  };
  const { skills } = make();
  await skills.install(big.id);
  expect(peak).toBe(8);
});

it("파일 하나가 실패하면 남은 파일은 더 받으러 가지 않는다", async () => {
  const { it: big, files } = bigItem(40);
  lib.skills.push(big);
  let calls = 0;
  fetchText = async (u) => {
    calls++;
    const i = Number(/f\/(\d+)\.md/.exec(u)![1]);
    await new Promise((r) => setImmediate(r));
    if (i === 0) throw new Error("404");
    return files[i]!.text;
  };
  const { skills } = make();
  await expect(skills.install(big.id)).rejects.toThrow("지금은 받을 수 없어요");
  await new Promise((r) => setTimeout(r, 20));
  expect(calls).toBeLessThanOrEqual(16); // 처음 8개와, 실패가 알려지기 전 이미 시작한 몇 개까지만
});

it("파일 300개 스킬도 빠르게 받으면 설치된다", async () => {
  const { it: big, files } = bigItem(300);
  lib.skills.push(big);
  fetchText = (u) => Promise.resolve(files[Number(/f\/(\d+)\.md/.exec(u)![1])]!.text);
  const { skills, st } = make();
  await skills.install(big.id);
  expect(skill(st, big.id).installed).toBe(true);
});

it("파일이 많으면 제한 시간이 늘지만 멈추면 여전히 거절한다", async () => {
  const { it: big } = bigItem(300);
  lib.skills.push(big);
  vi.useFakeTimers();
  fetchText = () => new Promise<string>(() => {});
  const { skills } = make();
  const rejected = expect(skills.install(big.id)).rejects.toThrow("지금은 받을 수 없어요");
  await vi.advanceTimersByTimeAsync(89_000); // 300 x 300ms = 90초
  expect(existsSync(join(dir, "skills", `.tmp-${big.id}`))).toBe(false);
  await vi.advanceTimersByTimeAsync(2_000);
  await rejected;
  expect(existsSync(join(dir, "skills", big.id))).toBe(false);
});

function localSkill(name: string, md?: string) {
  const d = join(home, ".claude", "skills", name);
  mkdirSync(d, { recursive: true });
  if (md !== undefined) writeFileSync(join(d, "SKILL.md"), md);
}

it("내 PC의 스킬을 불러온다", () => {
  localSkill("foo", "---\nname: foo\ndescription: 설명\ncategory: 문서\npurpose: 회의록 정리\n---\n본문");
  localSkill("empty");
  const { skills, st } = make();
  expect(skills.importLocal()).toBe(1);
  expect(skill(st, "pc-foo")).toMatchObject({
    name: "foo",
    desc: "설명",
    category: "문서",
    purpose: "회의록 정리",
    source: "pc",
    installed: true,
    url: null,
    access: "write",
    license: null,
  });
  expect(readFileSync(join(dir, "skills", "pc-foo", "SKILL.md"), "utf8")).toBe(
    "---\nname: foo\ndescription: 설명\ncategory: 문서\npurpose: 회의록 정리\n---\n본문",
  );
  expect(existsSync(join(dir, "skills", "pc-empty"))).toBe(false);
});

it("머리말이 없으면 폴더 이름과 빈 글을 쓴다", () => {
  localSkill("bar", "머리말 없는 본문");
  const { skills, st } = make();
  skills.importLocal();
  expect(skill(st, "pc-bar")).toMatchObject({ name: "bar", desc: "" });
});

it("다시 불러와도 겹치지 않는다", () => {
  localSkill("foo", "---\nname: foo\ndescription: 설명\n---\n본문");
  const { skills, st } = make();
  skills.importLocal();
  skills.importLocal();
  expect(st.get().skills.filter((k) => k.id === "pc-foo")).toHaveLength(1);
});

it("스킬 폴더가 없으면 0이다", () => {
  const { skills, st } = make();
  expect(skills.importLocal()).toBe(0);
  expect(st.get().skills.filter((k) => k.source === "pc")).toEqual([]);
});

it("불러오기는 목록 스킬의 받음 표시를 건드리지 않는다", async () => {
  localSkill("foo", "---\nname: foo\n---\n");
  const { skills, st } = make();
  await skills.install(item.id);
  skills.importLocal();
  expect(skill(st, item.id).installed).toBe(true);
});

const versions = () => JSON.parse(readFileSync(join(dir, "skills", VERSIONS_FILE), "utf8")) as Record<string, number>;
const raise = (v: number, files = FILES) => {
  const next = { ...item, version: v, sha256: skillHash(files), files: files.map((f) => f.path) };
  lib = { ...lib, skills: [next, bad] };
  return next;
};

it("목록 스킬은 라이브러리에서 오고 판 · 숨김이 실린다", () => {
  lib = {
    ...lib,
    skills: [
      { ...item, version: 3, state: "hidden" },
      { ...bad, state: "revoked" },
    ],
  };
  const { st } = make();
  expect(st.get().skills.map((k) => k.id)).toEqual([item.id, bad.id]);
  expect(skill(st, item.id)).toMatchObject({ version: 3, state: "hidden" });
  expect(skill(st, bad.id)).toMatchObject({ state: "revoked", installed: false });
});

it("받으면 판을 기록하고, 기록이 없는 옛 사본은 1판으로 본다", async () => {
  const { skills } = make();
  expect(skills.installedVersion(item.id)).toBeNull();
  await skills.install(item.id);
  expect(versions()).toEqual({ [item.id]: 1 });
  rmSync(join(dir, "skills", VERSIONS_FILE));
  expect(skills.installedVersion(item.id)).toBe(1);
});

it("판이 오르면 받아 둔 사본을 새 판으로 바꾼다", async () => {
  const { skills, st } = make();
  await skills.install(item.id);
  const files = [
    { path: "SKILL.md", text: "새 본문" },
    { path: "ref/x.md", text: "참고" },
  ];
  raise(2, files);
  fetchText = (u) => Promise.resolve(files.find((f) => u.endsWith(`/${f.path}`))!.text);
  await skills.update();
  expect(readFileSync(join(dir, "skills", item.id, "SKILL.md"), "utf8")).toBe("새 본문");
  expect(skills.installedVersion(item.id)).toBe(2);
  expect(skill(st, item.id)).toMatchObject({ installed: true, version: 2 });
  expect(readdirSync(join(dir, "skills")).sort()).toEqual([VERSIONS_FILE, item.id]);
});

it("받지 않은 스킬은 판이 올라도 update가 받지 않는다", async () => {
  const { skills } = make();
  raise(2);
  await skills.update();
  expect(fetched).toEqual([]);
});

it("다시 받기에 실패하면 옛 사본과 판이 그대로다", async () => {
  const { skills, st } = make();
  await skills.install(item.id);
  raise(2);
  fetchText = () => Promise.reject(new Error("503"));
  await expect(skills.update()).resolves.toBeUndefined();
  expect(readFileSync(join(dir, "skills", item.id, "SKILL.md"), "utf8")).toBe("본문");
  expect(skills.installedVersion(item.id)).toBe(1);
  expect(readdirSync(join(dir, "skills")).sort()).toEqual([VERSIONS_FILE, item.id]);
  expect(skill(st, item.id).installed).toBe(true);
});

it("철회되면 사본을 지우고 installed가 false, install은 거절한다", async () => {
  const { skills, st } = make();
  await skills.install(item.id);
  lib = { ...lib, skills: [{ ...item, state: "revoked" }, bad] };
  await skills.update();
  expect(existsSync(join(dir, "skills", item.id))).toBe(false);
  expect(versions()).toEqual({});
  expect(skill(st, item.id)).toMatchObject({ installed: false, state: "revoked" });
  await expect(skills.install(item.id)).rejects.toThrow("철회된 스킬이에요");
});

it("받는 중에 철회되면 바꿔 넣지 않는다", async () => {
  const release: Record<string, (t: string) => void> = {};
  fetchText = (u) => new Promise<string>((r) => (release[u] = r));
  const { skills } = make();
  const p = skills.install(item.id);
  const rejected = expect(p).rejects.toThrow("철회된 스킬이에요");
  lib = { ...lib, skills: [{ ...item, state: "revoked" }, bad] };
  // 파일 둘을 동시에 받으니 둘 다 요청된 뒤 풀어 준다
  await vi.waitFor(() => expect(fetched.length).toBe(FILES.length));
  for (const u of fetched) release[u]!(body(u));
  await rejected;
  expect(existsSync(join(dir, "skills", item.id))).toBe(false);
  expect(readdirSync(join(dir, "skills"))).toEqual([]);
});

it("다른 스킬을 다시 받는 중에도 철회는 바로 실행에서 빠진다", async () => {
  const other: LibSkill = { ...item, id: "t-other", dir: "skills/other" };
  lib = { ...lib, skills: [item, other] };
  const { skills, st } = make();
  await skills.install(item.id);
  await skills.install(other.id);
  const release: Record<string, (t: string) => void> = {};
  fetched = [];
  fetchText = (u) => new Promise<string>((r) => (release[u] = r));
  lib = {
    ...lib,
    skills: [
      { ...item, version: 2 },
      { ...other, state: "revoked" },
    ],
  };
  const p = skills.update();
  expect(skill(st, other.id)).toMatchObject({ installed: false, state: "revoked" });
  expect(existsSync(join(dir, "skills", other.id))).toBe(false);
  // 파일 둘을 동시에 받으니 둘 다 요청된 뒤 풀어 준다
  await vi.waitFor(() => expect(fetched.length).toBe(FILES.length));
  for (const u of fetched) release[u]!(body(u));
  await p;
  expect(skills.installedVersion(item.id)).toBe(2);
  expect(versions()).toEqual({ [item.id]: 2 });
});

it("catalogSkill은 features · strengths · limitations를 화면 스킬로 넘긴다", () => {
  const k = catalogSkill({ ...item, features: ["a다."], strengths: ["b다."], limitations: ["c다."] }, false);
  expect([k.features, k.strengths, k.limitations]).toEqual([["a다."], ["b다."], ["c다."]]);
});

it("catalogSkill은 when을 화면 스킬로 넘긴다", () => {
  expect(catalogSkill({ ...item, when: "회의 끝나고 공지를 쓸 때" }, false).when).toBe("회의 끝나고 공지를 쓸 때");
  expect(catalogSkill(item, false).when).toBeUndefined();
});
