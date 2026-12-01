import { describe, expect, it } from "vitest";
import type { UsageDraft } from "../src/api";
import type { Usage } from "../src/snapshot";
import { buildStages, FRAMES, PRESET_SAMPLES, settingLabel, stageMd, USAGE_SAMPLES } from "../src/usage";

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
      "---\nid: dev.plan\nframe: dev\nstage: plan\ntitle: 기획\nprovider: claude-code\naccess: read\n---\n\n## 역할\nR\n\n## 할 일\n1. T1\n   - 쓸 것: 없음\n2. T2\n   - 쓸 것: 없음\n\n## 하지 말 것\n- D\n\n## 결과 형식\n### 요약\nG\n",
    );
  });
  it("견본은 틀마다 하나이고 단계가 틀 순서와 같다", () => {
    for (const f of ["dev", "lecture"] as const)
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
    expect(st.map((x) => x.provider)).toEqual(["claude-code", "claude-code", "codex", "claude-code"]);
    expect(st[2]!.md).toContain("## 할 일\n1. 작은 단위로 나눠 하나씩 구현한다");
    expect(st[2]!.tasks).toEqual(["작은 단위로 나눠 하나씩 구현한다"]);
    // 역할 · 하지 말 것은 그 틀 견본의 같은 과정에서 온다
    expect(st[2]!.md).toContain(USAGE_SAMPLES.dev.stages[2]!.role);
    expect(st[2]!.md).toContain(USAGE_SAMPLES.dev.stages[2]!.dont[0]!);
  });

  it("프리셋 견본은 시안의 셋이고 스킬은 검증 목록에 있는 것만 단다", () => {
    expect(PRESET_SAMPLES.map((p) => [p.name, p.frame])).toEqual([
      ["웹 앱 개발", "dev"],
      ["강의 슬라이드", "lecture"],
      ["데이터 분석", "dev"],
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
    ]);
  });
});
