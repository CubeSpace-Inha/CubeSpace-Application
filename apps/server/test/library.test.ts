import { readFileSync } from "node:fs";
import { parseLibrary, type LibFrame, type LibSkill } from "@cubespace/protocol";
import { describe, expect, it } from "vitest";
import { itemHash, loadLibrary, type Published } from "../src/library";
import { checkWhen, readLibraryFile } from "./helpers";

type Raw = { frames: LibFrame[]; skills: LibSkill[] };
const raw = (): Raw => {
  const base = readLibraryFile("library.json") as Raw;
  return { ...base, skills: [...base.skills, ...(readLibraryFile("archive-releases.json") as LibSkill[])] };
};
const pub = () => readLibraryFile("published.json") as Published;

describe("라이브러리 원본", () => {
  it("library.json은 parseLibrary를 지난다", () => {
    const r = raw();
    expect(Object.keys(r).sort()).toEqual(["frames", "skills"]);
    // 모르는 칸은 parseLibrary가 조용히 버리므로, 파일에 적은 그대로 나가는지까지 본다
    expect(parseLibrary({ ...r, version: "x" })).toEqual({ ...r, version: "x" });
  });

  it("낸 틀은 id · 크기 · 과정(개수 · 차례 · key · 권한)이 published.json과 같다", () => {
    const { frames } = loadLibrary(raw());
    for (const p of pub().frames) {
      const f = frames.find((x) => x.id === p.id);
      expect(f && { size: f.size, stages: f.stages.map((s) => [s.key, s.access]) }, p.id).toEqual({
        size: p.size,
        stages: p.stages,
      });
    }
  });

  it("낸 스킬 id는 모두 library.json에 있다", () => {
    const ids = new Set(raw().skills.map((s) => s.id));
    expect(pub().skills.filter((p) => !ids.has(p.id))).toEqual([]);
  });

  it("library.json의 틀 · 스킬은 모두 published.json에 적혀 있다", () => {
    const r = raw();
    const p = pub();
    expect(r.frames.filter((f) => !p.frames.some((x) => x.id === f.id)).map((f) => f.id)).toEqual([]);
    expect(r.skills.filter((s) => !p.skills.some((x) => x.id === s.id)).map((s) => s.id)).toEqual([]);
    // 한 id를 두 줄에 적으면 어느 기록과 비교할지 모호해진다
    expect(new Set(p.frames.map((x) => x.id)).size).toBe(p.frames.length);
    expect(new Set(p.skills.map((x) => x.id)).size).toBe(p.skills.length);
  });

  it("항목마다 history의 판은 늘기만 하고, 마지막 줄이 지금 version · 내용 해시와 같다", () => {
    const { frames, skills } = loadLibrary(raw());
    const p = pub();
    type Row = [name: string, history: { version: number; hash: string }[], cur: LibFrame | LibSkill | undefined];
    const rows = [
      ...p.frames.map((x): Row => [`틀 ${x.id}`, x.history, frames.find((f) => f.id === x.id)]),
      ...p.skills.map((x): Row => [`스킬 ${x.id}`, x.history, skills.find((s) => s.id === x.id)]),
    ];
    for (const [name, history, cur] of rows) {
      const vs = history.map((h) => h.version);
      expect(vs.length > 0 && vs.every((v, i) => (i === 0 ? v >= 1 : v > vs[i - 1]!)), name).toBe(true);
      expect(history.at(-1), name).toEqual(cur && { version: cur.version, hash: itemHash(cur) });
    }
  });

  it("loadLibrary의 version은 같은 내용이면 같고 과정 제목만 바꿔도 달라진다", () => {
    const a = loadLibrary(raw());
    expect(a.version).toMatch(/^[0-9a-f]{16}$/);
    expect(loadLibrary(raw()).version).toBe(a.version);
    const changed = raw();
    changed.frames[0]!.stages[0]!.title += " 다시";
    expect(loadLibrary(changed).version).not.toBe(a.version);
  });

  it("loadLibrary는 모양이 틀리면 던진다", () => {
    expect(() => loadLibrary(null)).toThrow();
    expect(() => loadLibrary({ frames: [], skills: [] })).toThrow();
  });
});

it("앱 기본 스킬은 모두 서버 공개 이력에 등록되어 있다", () => {
  const appSkills = JSON.parse(readFileSync(new URL("../../core/src/skills/list.json", import.meta.url), "utf8")) as {
    id: string;
  }[];
  const published = new Set(pub().skills.map((s) => s.id));
  expect(appSkills.filter((s) => !published.has(s.id)).map((s) => s.id)).toEqual([]);
});

it("앱 목록과 서버 번들 스킬은 purpose · when이 비지 않고 서로 같다", () => {
  const read = (url: string) => JSON.parse(readFileSync(new URL(url, import.meta.url), "utf8")) as LibSkill[];
  const appSkills = read("../../core/src/skills/list.json");
  const releases = readLibraryFile("archive-releases.json") as LibSkill[];
  const bundle = [...(readLibraryFile("library.json") as Raw).skills, ...releases];
  const shared = ["title", "category", "purpose", "example", "options", "when"] as const;
  const targets = [...appSkills, ...releases];
  expect(targets).toHaveLength(184);
  for (const a of targets) {
    expect(a.purpose?.trim(), a.id).toBeTruthy();
    expect(checkWhen(a.when ?? ""), a.id).toBe(true);
    const b = bundle.find((x) => x.id === a.id);
    expect(b, a.id).toBeDefined();
    for (const k of shared) expect(b?.[k], `${a.id} ${k}`).toEqual(a[k]);
    expect(b?.files, a.id).toEqual(a.files);
    expect(b?.sha256, a.id).toBe(a.sha256);
  }
});
