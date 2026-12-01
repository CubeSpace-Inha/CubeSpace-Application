import { describe, expect, it } from "vitest";
import type { UsageDraft } from "../src/api";
import type { Usage } from "../src/snapshot";
import {
  buildStages,
  draftFromSample,
  filterSettings,
  FRAMES,
  PRESET_SAMPLES,
  settingLabel,
  stageAccess,
  stagesMatchFrame,
  stageMd,
  USAGE_SAMPLES,
} from "../src/usage";

// 개발 틀 초안: 구현 과정의 할 일만 하나 적었다
const draft: UsageDraft = {
  name: "웹 앱 개발",
  purpose: "",
  frame: "dev",
  priorities: [],
  flags: [],
  stages: FRAMES.dev.stages.map(([key, title, access]) => ({
    key,
    title,
    access,
    tasks: key === "implement" ? ["작은 단위로 나눠 하나씩 구현한다"] : [],
    skills: [],
  })),
};

describe("용도 틀", () => {
  it("틀 순서: 개발은 기획 · 설계 · 구현 · 검토, 구현만 쓰기", () => {
    expect(FRAMES.dev.stages.map((s) => s[1])).toEqual(["기획", "설계", "구현", "검토"]);
    expect(FRAMES.dev.stages.filter((s) => s[2] === "write").map((s) => s[0])).toEqual(["implement"]);
    expect(FRAMES.lecture.stages.map((s) => s[0])).toEqual(["plan", "research", "write", "review"]);
  });
  it("단계 파일: 머리말 · 역할 · 할 일 · 하지 말 것 · 결과 형식", () => {
    const md = stageMd("dev", {
      key: "plan",
      title: "기획",
      access: "read",
      role: "R",
      tasks: ["T1", "T2"],
      dont: ["D"],
      result: [["요약", "G"]],
    });
    expect(md).toBe(
      "---\nid: dev.plan\nframe: dev\nstage: plan\ntitle: 기획\nprovider: codex\naccess: read\n---\n\n## 역할\nR\n\n## 할 일\n1. T1\n   - 쓸 것: 없음\n2. T2\n   - 쓸 것: 없음\n\n## 하지 말 것\n- D\n\n## 결과 형식\n### 요약\nG\n",
    );
  });
  it("견본은 틀마다 하나이고 단계가 틀 순서와 같다", () => {
    for (const f of ["dev", "lecture", "quick"] as const)
      expect(USAGE_SAMPLES[f].stages.map((s) => s.key)).toEqual(FRAMES[f].stages.map((s) => s[0]));
    expect(USAGE_SAMPLES.dev.purpose).toBe("React와 TypeScript로 만드는 웹 앱 개발");
  });
});

describe("프리셋", () => {
  const u: Usage = {
    ...draft,
    id: "u1",
    version: 1,
    savedAt: 0,
    stages: buildStages(draft).map((x) => ({ ...x, sha256: "" })),
  };

  it("범위 글은 시안 말이다", () => {
    expect(settingLabel(u, "all")).toBe("전체 과정");
    expect(settingLabel(u, "plan")).toBe("기획만");
  });

  it("buildStages가 과정마다 맡는 AI와 md를 채운다", () => {
    const st = buildStages(draft);
    expect(st.map((x) => x.provider)).toEqual(["codex", "codex", "codex", "codex"]);
    expect(st[2]!.md).toContain("## 할 일\n1. 작은 단위로 나눠 하나씩 구현한다");
    expect(st[2]!.tasks).toEqual(["작은 단위로 나눠 하나씩 구현한다"]);
    // 역할 · 하지 말 것은 그 틀 견본의 같은 과정에서 온다
    expect(st[2]!.md).toContain(USAGE_SAMPLES.dev.stages[2]!.role);
    expect(st[2]!.md).toContain(USAGE_SAMPLES.dev.stages[2]!.dont[0]!);
  });

  it("프리셋 견본은 시안의 넷이고 스킬은 검증 목록에 있는 것만 단다", () => {
    expect(PRESET_SAMPLES.map((p) => [p.name, p.frame])).toEqual([
      ["웹 앱 개발", "dev"],
      ["강의 슬라이드", "lecture"],
      ["데이터 분석", "dev"],
      ["오타 고치기", "quick"],
    ]);
    expect(PRESET_SAMPLES[1]!.priorities).toEqual(["쉬운 말", "출처 표기", "한 장에 한 가지"]);
    expect(PRESET_SAMPLES[2]!.stages[2]!.tasks).toEqual([
      "작은 단계로 나눠 하나씩 돌린다",
      "단계마다 중간 결과를 확인한다",
      "난수 시드를 고정한다",
    ]);
    expect(PRESET_SAMPLES.map((p) => p.stages.map((s) => s.skills))).toEqual([
      [[], [], ["anthropics-skills-frontend-design"], []],
      [[], [], ["anthropics-skills-theme-factory"], []],
      [[], [], [], []],
      [[]],
    ]);
  });
});

describe("draftFromSample", () => {
  it("용도 글이 견본과 같으면 그 견본이다", () => {
    expect(draftFromSample("대학 강의에 쓸 슬라이드 자료 만들기", "big")).toMatchObject({
      name: "강의 슬라이드",
      frame: "lecture",
    });
  });
  it("낱말로 견본을 고르고 이름은 앞 18자다", () => {
    const text = "신입생 수업 교안을 주마다 만들어야 해요";
    expect(draftFromSample(text, "big").frame).toBe("lecture");
    expect(draftFromSample(text, "big").name).toBe(text.slice(0, 18));
    expect(draftFromSample(text, "big").purpose).toBe(text);
    expect(draftFromSample("파이썬으로 통계 내기", "big").priorities).toEqual([
      "다시 돌려도 같게",
      "가정 밝히기",
      "작은 단위로",
    ]);
    expect(draftFromSample("블로그 만들기", "big").priorities).toEqual([
      "타입 안전성",
      "작은 단위로",
      "기존 규칙 존중",
    ]);
    expect(draftFromSample("블로그 만들기", "big").flags).toEqual([]);
  });
});

describe("draftFromSample 작은 작업", () => {
  it("견본과 같은 글이면 그 견본이다", () => {
    const d = draftFromSample("문서와 주석의 오타 고치기", "small");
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
    const d = draftFromSample(text, "small");
    expect(d.frame).toBe("quick");
    expect(d.name).toBe(text.slice(0, 18));
    expect(d.stages[0]!.tasks).toEqual(["오타 찾기", "문장 다듬기", "띄어쓰기 맞추기"]);
    expect(draftFromSample("아무 글", "small").frame).toBe("quick");
  });
  it("큰 작업은 그대로이고 크기가 다르면 다른 크기의 견본을 고르지 않는다", () => {
    expect(draftFromSample("React와 TypeScript로 만드는 웹 앱 개발", "big").frame).toBe("dev");
    expect(draftFromSample("문서와 주석의 오타 고치기", "big").frame).not.toBe("quick");
    expect(draftFromSample("React와 TypeScript로 만드는 웹 앱 개발", "small").frame).toBe("quick");
  });
  it("quick 초안은 틀과 맞고 전환 목록 글은 과정 이름이다", () => {
    const d = draftFromSample("오타", "small");
    expect(stagesMatchFrame(d)).toBe(true);
    const st = buildStages(d).map((x) => ({ ...x, sha256: "x" }));
    expect(st[0]!.md).toContain("frame: quick");
    const u: Usage = { ...d, id: "u1", version: 1, savedAt: 0, stages: st };
    expect(settingLabel(u, "all")).toBe("바로 하기");
    expect(settingLabel(u, "do")).toBe("바로 하기만");
  });
  it("stageAccess는 틀에 적힌 권한이다", () => {
    expect(stageAccess("dev", "implement")).toBe("write");
    expect(stageAccess("dev", "plan")).toBe("read");
    expect(stageAccess("dev", "nope")).toBeNull();
  });
  it("buildStages는 초안의 access를 믿지 않는다", () => {
    const st = buildStages({ ...draft, stages: draft.stages.map((x) => ({ ...x, access: "write" as const })) });
    expect(st.map((x) => x.access)).toEqual(["read", "read", "write", "read"]);
    expect(st[0]!.md).toContain("access: read");
  });
});

describe("filterSettings", () => {
  const row = (usage: string) => ({ usage, stage: "all" });
  it.each([
    [["a", "b", "c"], 1, "a", ["b", "c"], 0],
    [["a", "b", "c"], 1, "b", ["a", "c"], 1],
    [["a", "b"], 1, "b", ["a"], 0],
    [["a"], 0, "a", [], 0],
  ])("%j current %i에서 %s를 빼면 %j, current %i", (list, cur, del, left, next) => {
    const c = { settings: list.map(row), current: cur };
    filterSettings(c, (x) => x.usage !== del);
    expect(c.settings).toEqual(left.map(row));
    expect(c.current).toBe(next);
  });
});
