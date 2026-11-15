import { describe, expect, it } from "vitest";
import { FRAMES, stageMd, USAGE_SAMPLES } from "../src/usage";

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
