import { describe, expect, it, test } from "vitest";
import type { UsageDraft } from "../src/api";
import {
  DEFAULT_FRAMES,
  draftFromSample,
  frameInfos,
  isSmall,
  runMd,
  stageAccess,
  stagesMatchFrame,
  stagesOf,
  compatible,
  parseLibrary,
  type LibFrame,
  type LibSkill,
  type Library,
} from "../src/library";
import type { Usage } from "../src/snapshot";
import { settingLabel } from "../src/usage";

// 개발 틀 초안: 구현 과정의 할 일만 하나 적었다
const draft: UsageDraft = {
  name: "웹 앱 개발",
  purpose: "",
  frame: "dev",
  priorities: [],
  flags: [],
  stages: DEFAULT_FRAMES[0]!.stages.map(({ key, title, access }) => ({
    key,
    title,
    access,
    tasks: key === "implement" ? ["작은 단위로 나눠 하나씩 구현한다"] : [],
    skills: [],
  })),
};

test("DEFAULT_FRAMES는 옛 FRAMES와 과정이 같다", () => {
  const keys = Object.fromEntries(DEFAULT_FRAMES.map((f) => [f.id, f.stages.map((s) => s.key)]));
  expect(keys).toEqual({
    dev: ["plan", "design", "implement", "review"],
    lecture: ["plan", "research", "write", "review"],
    quick: ["do"],
  });
  expect(DEFAULT_FRAMES.map((f) => [f.id, f.size, f.version])).toEqual([
    ["dev", "big", 2],
    ["lecture", "big", 1],
    ["quick", "small", 1],
  ]);
  expect(DEFAULT_FRAMES[0]!.stages.filter((s) => s.access === "write").map((s) => s.key)).toEqual(["implement"]);
});
test("runMd는 틀의 지시문과 프리셋의 할 일로 만든다", () => {
  const md = runMd(DEFAULT_FRAMES[0]!, { key: "implement", tasks: ["A 하기"] })!;
  expect(md).toContain("access: write");
  expect(md).toContain("1. A 하기");
  expect(md).toContain(DEFAULT_FRAMES[0]!.stages[2]!.dont[0]!);
  expect(md).toContain("### 구현 단위");
  expect(runMd(DEFAULT_FRAMES[0]!, { key: "nope", tasks: [] })).toBeNull();
});
test("모르는 틀", () => {
  expect(isSmall(DEFAULT_FRAMES, "gone")).toBe(false);
  expect(stageAccess(DEFAULT_FRAMES, "gone", "plan")).toBeNull();
  expect(stagesMatchFrame(DEFAULT_FRAMES, { frame: "gone", stages: [] })).toBe(false);
});
test("draftFromSample은 숨긴 틀의 견본을 건너뛴다", () => {
  const frames = DEFAULT_FRAMES.map((f) => (f.id === "lecture" ? { ...f, hidden: true as const } : f));
  expect(draftFromSample(frames, "강의 슬라이드", "big").frame).toBe("dev");
});
test("쓸 수 있는 견본이 없으면 숨기지 않은 같은 크기 틀로 만든다", () => {
  const tiny: LibFrame = {
    ...DEFAULT_FRAMES[2]!,
    id: "tiny",
    stages: [{ ...DEFAULT_FRAMES[2]!.stages[0]!, title: "짧게" }],
  };
  const frames = [...DEFAULT_FRAMES.map((f) => (f.id === "quick" ? { ...f, hidden: true as const } : f)), tiny];
  const d = draftFromSample(frames, "오타", "small");
  expect(d.frame).toBe("tiny");
  expect(d.stages.map((s) => s.tasks)).toEqual([["짧게"]]);
});

describe("틀", () => {
  it("틀 순서: 개발은 기획 · 설계 · 구현 · 검토", () => {
    expect(DEFAULT_FRAMES[0]!.stages.map((s) => s.title)).toEqual(["기획", "설계", "구현", "검토"]);
    expect(DEFAULT_FRAMES.map((f) => f.name)).toEqual(["개발", "강의자료", "간단"]);
  });
  it("frameInfos는 지시문 본문 없이 과정의 key · 제목 · 권한만 싣는다", () => {
    const [dev] = frameInfos(DEFAULT_FRAMES);
    expect(dev).toEqual({
      id: "dev",
      name: "개발",
      size: "big",
      version: 2,
      hidden: false,
      stages: [
        { key: "plan", title: "기획", access: "read" },
        { key: "design", title: "설계", access: "read" },
        { key: "implement", title: "구현", access: "write" },
        { key: "review", title: "검토", access: "read" },
      ],
    });
    expect(frameInfos([{ ...DEFAULT_FRAMES[2]!, hidden: true }])[0]!.hidden).toBe(true);
  });
  it("작은 작업은 quick 틀뿐이다", () => {
    expect(DEFAULT_FRAMES.map((f) => isSmall(DEFAULT_FRAMES, f.id))).toEqual([false, false, true]);
  });
  it("stageAccess는 틀에 적힌 권한이다", () => {
    expect(stageAccess(DEFAULT_FRAMES, "dev", "implement")).toBe("write");
    expect(stageAccess(DEFAULT_FRAMES, "dev", "plan")).toBe("read");
    expect(stageAccess(DEFAULT_FRAMES, "dev", "nope")).toBeNull();
  });
});

describe("stagesOf", () => {
  it("과정마다 맡는 AI를 채우고 할 일은 초안 그대로다", () => {
    const st = stagesOf(DEFAULT_FRAMES, draft);
    expect(st.map((x) => x.provider)).toEqual(["codex", "codex", "codex", "codex"]);
    expect(st[2]!.tasks).toEqual(["작은 단위로 나눠 하나씩 구현한다"]);
    expect(st[2]).not.toHaveProperty("md");
    expect(st[2]).not.toHaveProperty("sha256");
  });
  it("stagesOf는 초안의 access를 믿지 않는다", () => {
    const st = stagesOf(DEFAULT_FRAMES, {
      ...draft,
      stages: draft.stages.map((x) => ({ ...x, access: "write" as const })),
    });
    expect(st.map((x) => x.access)).toEqual(["read", "read", "write", "read"]);
  });
});

describe("draftFromSample", () => {
  it("용도 글이 견본과 같으면 그 견본이다", () => {
    expect(draftFromSample(DEFAULT_FRAMES, "대학 강의에 쓸 슬라이드 자료 만들기", "big")).toMatchObject({
      name: "강의 슬라이드",
      frame: "lecture",
    });
  });
  it("낱말로 견본을 고르고 이름은 앞 18자다", () => {
    const text = "신입생 수업 교안을 주마다 만들어야 해요";
    expect(draftFromSample(DEFAULT_FRAMES, text, "big").frame).toBe("lecture");
    expect(draftFromSample(DEFAULT_FRAMES, text, "big").name).toBe(text.slice(0, 18));
    expect(draftFromSample(DEFAULT_FRAMES, text, "big").purpose).toBe(text);
    expect(draftFromSample(DEFAULT_FRAMES, "파이썬으로 통계 내기", "big").priorities).toEqual([
      "다시 돌려도 같게",
      "가정 밝히기",
      "작은 단위로",
    ]);
    expect(draftFromSample(DEFAULT_FRAMES, "블로그 만들기", "big").priorities).toEqual([
      "타입 안전성",
      "작은 단위로",
      "기존 규칙 존중",
    ]);
    expect(draftFromSample(DEFAULT_FRAMES, "블로그 만들기", "big").flags).toEqual([]);
  });
});

describe("draftFromSample 작은 작업", () => {
  it("견본과 같은 글이면 그 견본이다", () => {
    const d = draftFromSample(DEFAULT_FRAMES, "문서와 주석의 오타 고치기", "small");
    expect(d).toMatchObject({ frame: "quick", name: "오타 고치기", priorities: ["뜻은 그대로", "바꾼 곳만 알리기"] });
    expect(d.stages).toHaveLength(1);
    expect(d.stages[0]).toMatchObject({
      key: "do",
      access: "write",
      tasks: ["오타 찾기", "문장 다듬기", "띄어쓰기 맞추기"],
    });
  });
  it("아무 글이면 작은 견본에 글 앞 18자를 이름으로 단다", () => {
    const text = "아무 글이나 길게 길게 길게 길게 길게 써 본다";
    const d = draftFromSample(DEFAULT_FRAMES, text, "small");
    expect(d.frame).toBe("quick");
    expect(d.name).toBe(text.slice(0, 18));
    expect(d.stages[0]!.tasks).toEqual(["오타 찾기", "문장 다듬기", "띄어쓰기 맞추기"]);
    expect(draftFromSample(DEFAULT_FRAMES, "아무 글", "small").frame).toBe("quick");
  });
  it("큰 작업은 그대로이고 크기가 다르면 다른 크기의 견본을 고르지 않는다", () => {
    expect(draftFromSample(DEFAULT_FRAMES, "React와 TypeScript로 만드는 웹 앱 개발", "big").frame).toBe("dev");
    expect(draftFromSample(DEFAULT_FRAMES, "문서와 주석의 오타 고치기", "big").frame).not.toBe("quick");
    expect(draftFromSample(DEFAULT_FRAMES, "React와 TypeScript로 만드는 웹 앱 개발", "small").frame).toBe("quick");
  });
  it("quick 초안은 틀과 맞고 전환 목록 글은 과정 이름이다", () => {
    const d = draftFromSample(DEFAULT_FRAMES, "오타", "small");
    expect(stagesMatchFrame(DEFAULT_FRAMES, d)).toBe(true);
    const st = stagesOf(DEFAULT_FRAMES, d);
    expect(runMd(DEFAULT_FRAMES[2]!, st[0]!)).toContain("frame: quick");
    const u: Usage = { ...d, id: "u1", version: 1, savedAt: 0, stages: st };
    expect(settingLabel(u, "all")).toBe("바로 하기");
    expect(settingLabel(u, "do")).toBe("바로 하기만");
  });
});

const skill: LibSkill = {
  id: "t-good",
  name: "good",
  desc: "설명",
  repo: "o/r",
  commit: "a".repeat(40),
  dir: "skills/good",
  files: ["SKILL.md"],
  sha256: "b".repeat(64),
  access: "read",
  license: "MIT",
  version: 1,
};
const lib = (over: object = {}, sk: object = {}): unknown => ({
  version: "v1",
  frames: structuredClone(DEFAULT_FRAMES),
  skills: [{ ...skill, ...sk }],
  ...over,
});
const withQuickHidden = () =>
  structuredClone(DEFAULT_FRAMES).map((f) => (f.id === "quick" ? { ...f, hidden: true } : f));
const twoSmall = () => {
  const q = structuredClone(DEFAULT_FRAMES[2]!);
  return [...structuredClone(DEFAULT_FRAMES), { ...q, id: "q2", stages: [...q.stages, { ...q.stages[0]!, key: "x" }] }];
};
const dupKey = () => {
  const fs = structuredClone(DEFAULT_FRAMES);
  fs[0]!.stages[1]!.key = fs[0]!.stages[0]!.key;
  return fs;
};

describe("parseLibrary", () => {
  it("올바른 라이브러리는 통과한다", () => {
    expect(parseLibrary(lib())).toEqual(lib());
  });
  it.each([
    ["스킬 id ../x", lib({}, { id: "../x" })],
    ["스킬 id pc-x", lib({}, { id: "pc-x" })],
    ["스킬 id .tmp-x", lib({}, { id: ".tmp-x" })],
    ["파일 ../a", lib({}, { files: ["../a"] })],
    ["repo a/b/c", lib({}, { repo: "a/b/c" })],
    ["commit main", lib({}, { commit: "main" })],
    ["sha256 abc", lib({}, { sha256: "abc" })],
    ["access admin", lib({}, { access: "admin" })],
    ["스킬 version 0", lib({}, { version: 0 })],
    ["모르는 state", lib({}, { state: "gone" })],
    ["겹친 스킬 id", lib({ skills: [skill, skill] })],
    ["겹친 과정 key", lib({ frames: dupKey() })],
    ["과정이 둘인 small 틀", lib({ frames: twoSmall() })],
    ["숨기지 않은 small 틀 없음", lib({ frames: withQuickHidden() })],
    ["겹친 틀 id", lib({ frames: [...DEFAULT_FRAMES, DEFAULT_FRAMES[0]] })],
    ["과정이 없는 big 틀", lib({ frames: [...DEFAULT_FRAMES, { ...DEFAULT_FRAMES[0]!, id: "zero", stages: [] }] })],
    ["문자열이 아닌 version", lib({ version: 1 })],
  ])("%s는 null이다", (_n, raw) => {
    expect(parseLibrary(raw)).toBeNull();
  });
  it("스킬 when은 문자열이면 남기고 아니면 null이다", () => {
    const ok = lib({}, { when: "회의 끝나고 공지를 쓸 때" });
    expect(parseLibrary(ok)).toEqual(ok);
    expect(parseLibrary(lib({}, { when: 3 }))).toBeNull();
  });
});

describe("parseLibrary 스킬 features · strengths · limitations", () => {
  it.each(["features", "strengths", "limitations"])("%s는 글자 배열이면 남기고 아니면 null이다", (k) => {
    const ok = lib({}, { [k]: ["a다.", "b다."] });
    expect(parseLibrary(ok)).toEqual(ok);
    expect(parseLibrary(lib({}, { [k]: "a다." }))).toBeNull();
    expect(parseLibrary(lib({}, { [k]: ["a", 3] }))).toBeNull();
    expect(Object.keys((parseLibrary(lib()) as Library).skills[0]!)).not.toContain(k);
  });
});

describe("compatible", () => {
  const base = parseLibrary(lib())!;
  const next = (f: (l: Library) => void) => {
    const l = structuredClone(base);
    f(l);
    return l;
  };
  it("지시문 · 이름만 바뀌면 맞다", () => {
    expect(
      compatible(
        base,
        next((l) => (l.frames[0]!.name = "다른 이름")),
      ),
    ).toBe(true);
  });
  it("철회된 스킬이 되살아나면 맞지 않다", () => {
    const revoked = next((l) => (l.skills[0]!.state = "revoked"));
    expect(compatible(revoked, base)).toBe(false);
    expect(compatible(base, revoked)).toBe(true);
  });
  it("스킬 version이 줄면 맞지 않다", () => {
    const v2 = next((l) => (l.skills[0]!.version = 2));
    expect(compatible(v2, base)).toBe(false);
  });
  it("틀 version이 2에서 1로 줄면 맞지 않다", () => {
    const v2 = next((l) => (l.frames[0]!.version = 2));
    const v1 = next((l) => (l.frames[0]!.version = 1));
    expect(compatible(v2, v1)).toBe(false);
    expect(compatible(v1, v2)).toBe(true);
  });
  it("틀 크기가 바뀌면 parseLibrary가 받아도 맞지 않다", () => {
    // quick을 big으로 바꾸고 다른 small 틀을 더하면 라이브러리 모양은 올바르다
    const frames = structuredClone(DEFAULT_FRAMES).map((f) => (f.id === "quick" ? { ...f, size: "big" } : f));
    const q2 = { ...structuredClone(DEFAULT_FRAMES.find((f) => f.id === "quick")!), id: "q2" };
    const resized = parseLibrary(lib({ frames: [...frames, q2] }));
    expect(resized).not.toBeNull();
    expect(compatible(base, resized!)).toBe(false);
  });
});
