import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LibSkill } from "@cubespace/protocol";
import { afterAll, describe, expect, it } from "vitest";
import { readLibraryFile } from "../helpers";
import { itemHash, loadLibrary, type Published } from "../../src/library";
import { runText } from "../../scripts/skillRelease/cli";
import { checkSkillText, syncText } from "../../scripts/skillRelease/text";

const made: string[] = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const frames = (readLibraryFile("library.json") as { frames: unknown[] }).frames;
const base = (readLibraryFile("archive-releases.json") as LibSkill[])[0]!;
const norm = (s: LibSkill): LibSkill => loadLibrary({ frames, skills: [s] }).skills[0]!;
const mk = (id: string, version: number, over: Partial<LibSkill> = {}): LibSkill => {
  const s: LibSkill = { ...base, id, version, ...over };
  if (!over.features) delete s.features;
  if (!over.strengths) delete s.strengths;
  if (!over.limitations) delete s.limitations;
  return s;
};
const clean = (s: LibSkill): Omit<LibSkill, "version"> => {
  const rest: Partial<LibSkill> = { ...s };
  delete rest.version;
  return rest as Omit<LibSkill, "version">;
};

const good = {
  purpose: "코드를 검토한다.",
  features: ["코드 변경을 읽고 문제를 짚는다.", "결과를 표로 정리한다."],
  strengths: ["빠르게 훑어 준다."],
  limitations: ["큰 저장소는 오래 걸린다."],
};

describe("checkSkillText", () => {
  it("통과 견본", () => expect(checkSkillText(good)).toEqual([]));
  const bad: [string, Parameters<typeof checkSkillText>[0]][] = [
    ["기능 0줄", { ...good, features: [] }],
    ["기능 4줄", { ...good, features: ["가나다라한다.", "가나다라한다.", "가나다라한다.", "가나다라한다."] }],
    ["장점 3줄", { ...good, strengths: ["가한다.", "나한다.", "다한다."] }],
    ["한계 0줄", { ...good, limitations: [] }],
    ["61자", { ...good, features: ["가".repeat(59) + "다."] }],
    ["다.로 안 끝남", { ...good, features: ["코드를 읽는다"] }],
    ["줄바꿈", { ...good, features: ["코드를\n읽는다."] }],
    ["한글 없음", { ...good, features: ["abc def."] }],
    ["SKILL.md", { ...good, features: ["skill.md를 읽는다."] }],
    ["본문에", { ...good, limitations: ["본문에 적힌 것만 따른다."] }],
    ["purpose와 같은 줄", { ...good, features: ["코드를 검토한다."] }],
  ];
  for (const [name, t] of bad) it(`위반: ${name}`, () => expect(checkSkillText(t).length).toBeGreaterThan(0));
});

describe("syncText", () => {
  const text = { features: ["일을 한다."], strengths: ["빠르다."], limitations: ["느릴 수 있다."] };
  const run = (releases: LibSkill[], bundled: LibSkill[], list: Omit<LibSkill, "version">[], published: Published) =>
    syncText({ selection: { skills: [{ id: "a", ...text }] }, releases, bundled, list, published, frames });

  it("새 글이 들어오면 판이 오르고 이력이 붙는다, 두 번째는 변화 없음", () => {
    const old = mk("a", 2);
    const published: Published = {
      frames: [],
      skills: [{ id: "a", history: [{ version: 2, hash: itemHash(norm(old)) }] }],
    };
    const r1 = run([old], [], [], published);
    expect(r1.changed).toEqual(["a"]);
    expect(r1.releases[0]!.version).toBe(3);
    expect(r1.releases[0]!.features).toEqual(text.features);
    expect(r1.published.skills[0]!.history.at(-1)).toEqual({ version: 3, hash: itemHash(norm(r1.releases[0]!)) });
    const r2 = run(r1.releases, [], [], r1.published);
    expect(r2.changed).toEqual([]);
    expect(r2.releases).toEqual(r1.releases);
    expect(r2.published).toEqual(r1.published);
  });

  it("선정표에 없고 글도 그대로인 번들 항목은 판이 그대로다", () => {
    const b = mk("b", 4);
    const published: Published = {
      frames: [],
      skills: [{ id: "b", history: [{ version: 4, hash: itemHash(norm(b)) }] }],
    };
    const r = run([], [b], [clean(b)], published);
    expect(r.changed).toEqual([]);
    expect(r.bundled[0]!.version).toBe(4);
  });

  it("선정표에 없어도 번들에서 글이 바뀌면 판이 오르고 list에도 복사된다", () => {
    const before = mk("c", 1);
    const after = mk("c", 1, text);
    const published: Published = {
      frames: [],
      skills: [{ id: "c", history: [{ version: 1, hash: itemHash(norm(before)) }] }],
    };
    const r = run([], [after], [clean(before)], published);
    expect(r.changed).toEqual(["c"]);
    expect(r.bundled[0]!.version).toBe(2);
    expect(r.list[0]!.features).toEqual(text.features);
    expect(r.list[0]!.limitations).toEqual(text.limitations);
    expect("version" in r.list[0]!).toBe(false);
  });
});

describe("runText", () => {
  it("파일을 읽어 고쳐 쓴다", () => {
    const dir = mkdtempSync(join(tmpdir(), "text-"));
    made.push(dir);
    const lib = join(dir, "library");
    mkdirSync(lib);
    const old = mk("a", 1);
    const text = { features: ["일을 한다."], strengths: ["빠르다."], limitations: ["느릴 수 있다."] };
    const w = (p: string, d: unknown) => writeFileSync(p, JSON.stringify(d));
    w(join(dir, "sel.json"), { skills: [{ id: "a", ...text }] });
    w(join(lib, "archive-releases.json"), [old]);
    w(join(lib, "library.json"), { frames, skills: [] });
    w(join(lib, "published.json"), {
      frames: [],
      skills: [{ id: "a", history: [{ version: 1, hash: itemHash(norm(old)) }] }],
    });
    w(join(dir, "list.json"), []);
    expect(runText({ selection: join(dir, "sel.json"), library: lib, list: join(dir, "list.json") })).toEqual(["a"]);
    const out = JSON.parse(readFileSync(join(lib, "archive-releases.json"), "utf8")) as LibSkill[];
    expect(out[0]!.version).toBe(2);
    expect(out[0]!.features).toEqual(text.features);
  });
});
