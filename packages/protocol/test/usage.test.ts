import { describe, expect, it } from "vitest";
import type { UsageDraft } from "../src/api";
import { DEFAULT_FRAMES, stagesOf } from "../src/library";
import type { Skill, Usage } from "../src/snapshot";
import {
  DEFAULT_PREFS,
  buildStages,
  reviewedRunMd,
  stageIssues,
  filterSettings,
  PRESET_SAMPLES,
  settingLabel,
  stageMd,
} from "../src/usage";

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

describe("용도 틀", () => {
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
});

describe("프리셋", () => {
  const u: Usage = {
    ...draft,
    id: "u1",
    version: 1,
    savedAt: 0,
    stages: stagesOf(DEFAULT_FRAMES, draft),
  };

  it("범위 글은 시안 말이다", () => {
    expect(settingLabel(u, "all")).toBe("전체 과정");
    expect(settingLabel(u, "plan")).toBe("기획만");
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

describe("사용자 지정 과정 검토", () => {
  const first = {
    key: "plan",
    title: "본문 작성",
    access: "write" as const,
    tasks: ["본문을 쓴다"],
    skills: ["writer"],
  };
  const last = { key: "proof", title: "교정", access: "read" as const, tasks: ["출처를 확인한다"], skills: [] };
  const custom = { ...draft, stages: [first, last] };
  const skills: Skill[] = [
    {
      id: "writer",
      name: "문서 편집",
      desc: "",
      source: "pc",
      url: null,
      installed: true,
      version: 1,
      access: "write",
      license: null,
    },
  ];

  it("틀에서 가져온 기획 키에도 확정한 권한과 새 역할을 반영한다", () => {
    expect(stageIssues(custom, skills)).toEqual([]);
    const stages = buildStages(custom);
    expect(stages[0]).toMatchObject({ access: "write", tasks: ["본문을 쓴다"], skills: ["writer"] });
    expect(reviewedRunMd(DEFAULT_FRAMES[0]!, stages[0]!)).toContain("access: write");
    expect(reviewedRunMd(DEFAULT_FRAMES[0]!, stages[0]!)).toContain("writer");
    expect(reviewedRunMd(DEFAULT_FRAMES[0]!, stages[0]!)).not.toContain("쓸 것: 없음");
    expect(reviewedRunMd(DEFAULT_FRAMES[0]!, stages[0]!)).not.toContain(DEFAULT_FRAMES[0]!.stages[0]!.role);
    expect(reviewedRunMd(DEFAULT_FRAMES[0]!, stages[1]!)).toContain("출처를 확인한다");
  });
  it("이름만 바꾼 틀 단계도 서버 지시문을 그대로 받는다", () => {
    const frame = DEFAULT_FRAMES[0]!;
    const renamed = { key: "plan", title: "요구 정리", access: "read" as const, tasks: ["요구를 적는다"], skills: [] };
    const [stage] = buildStages({ ...draft, stages: [renamed] });
    const md = reviewedRunMd(frame, stage!);
    expect(md).toContain("title: 요구 정리");
    expect(md).toContain(frame.stages[0]!.role);
    expect(md).toContain(frame.stages[0]!.dont[0]!);
    // 서버가 과정 제목을 고쳐도(라이브러리에서 허용하는 변경) 지시문이 빠지지 않는다
    const retitled = { ...frame, stages: frame.stages.map((s, i) => (i === 0 ? { ...s, title: "새 제목" } : s)) };
    expect(reviewedRunMd(retitled, stage!)).toContain(frame.stages[0]!.role);
  });
  it.each(["all", "../plan", "plan", ""])("잘못된 키 %j의 단계 위치를 보여 준다", (key) => {
    expect(stageIssues({ ...custom, stages: [first, { ...last, key }] }, skills).join(" ")).toContain("교정");
  });
  it("빈 단계·이름·할 일과 스킬 오류를 구체적으로 표시한다", () => {
    expect(stageIssues({ ...custom, stages: [] }, skills).length).toBeGreaterThan(0);
    const issues = stageIssues(
      {
        ...custom,
        stages: [
          { ...first, title: "  ", tasks: [" "] },
          { ...last, skills: ["writer", "missing"] },
        ],
      },
      skills,
    ).join(" ");
    for (const word of ["이름", "할 일", "교정", "문서 편집", "missing"]) expect(issues).toContain(word);
  });
});

describe("DEFAULT_PREFS", () => {
  it("패드 LED 밝기 기본값은 20%다(#75)", () => {
    expect(DEFAULT_PREFS.padLed).toBe(20);
  });
});
