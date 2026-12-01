import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSkills, LIST, rawUrl, skillHash, type ListItem } from "../src/skills";
import { createStore } from "../src/store";

const FILES = [
  { path: "SKILL.md", text: "본문" },
  { path: "ref/x.md", text: "참고" },
];
const item: ListItem = {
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
};
const bad: ListItem = { ...item, id: "t-bad", sha256: "0".repeat(64) };

let dir: string;
let home: string;
let fetched: string[];
let fetchText: (url: string) => Promise<string>;
const store = () => createStore();

function make(st = store()) {
  const skills = createSkills({ dataDir: dir, home, fetchText: (u) => (fetched.push(u), fetchText(u)), store: st });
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
  LIST.push(item, bad);
});
afterEach(() => {
  LIST.splice(LIST.indexOf(item), 1);
  LIST.splice(LIST.indexOf(bad), 1);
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

it("묶음 목록은 열세 개이고 견본 프리셋이 가리키는 둘이 들어 있다", () => {
  const real = LIST.filter((x) => x !== item && x !== bad);
  expect(real).toHaveLength(13);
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
  expect(readdirSync(join(dir, "skills"))).toEqual([item.id]); // 임시 폴더가 남지 않는다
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
  const evil = { ...item, id: "t-evil", ...more };
  evil.sha256 = skillHash(evil.files.map((path) => ({ path, text: "글" }))); // 해시는 맞아도
  fetchText = () => Promise.resolve("글");
  LIST.push(evil);
  try {
    const { skills } = make();
    await expect(skills.install(evil.id)).rejects.toThrow("파일 경로가 잘못된 스킬이에요");
    expect(fetched).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  } finally {
    LIST.splice(LIST.indexOf(evil), 1);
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
  expect(fetched).toHaveLength(1); // 둘째 파일을 더 받으러 가지 않는다
  expect(existsSync(join(dir, "skills", item.id))).toBe(false);
});

function localSkill(name: string, md?: string) {
  const d = join(home, ".claude", "skills", name);
  mkdirSync(d, { recursive: true });
  if (md !== undefined) writeFileSync(join(d, "SKILL.md"), md);
}

it("내 PC의 스킬을 불러온다", () => {
  localSkill("foo", "---\nname: foo\ndescription: 설명\n---\n본문");
  localSkill("empty");
  const { skills, st } = make();
  expect(skills.importLocal()).toBe(1);
  expect(skill(st, "pc-foo")).toMatchObject({
    name: "foo",
    desc: "설명",
    source: "pc",
    installed: true,
    url: null,
    access: "write",
    license: null,
  });
  expect(readFileSync(join(dir, "skills", "pc-foo", "SKILL.md"), "utf8")).toBe(
    "---\nname: foo\ndescription: 설명\n---\n본문",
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
