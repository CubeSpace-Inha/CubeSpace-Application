import { describe, expect, it } from "vitest";
import { decide, renderTable, verdictKey, type ReviewEntry, type ModelReview } from "../../scripts/skillRelease/review";

const model = (over: Partial<ModelReview> = {}): ModelReview => ({
  packageSha256: "h1",
  credential: "ok",
  exfiltration: "ok",
  remoteExec: "ok",
  injection: "ok",
  summary: "요약",
  access: "read",
  ...over,
});
const entry = (over: Partial<ReviewEntry> = {}): ReviewEntry => ({
  id: "a",
  kind: "official",
  repo: "o/r",
  commit: "c",
  dir: "skills/a",
  files: ["SKILL.md"],
  sha256: "h1",
  license: "MIT",
  executables: [],
  hits: [],
  model: model(),
  ...over,
});
const status = (e: ReviewEntry) => decide(e).status;

describe("decide", () => {
  it("정적 0건 + 모두 ok면 공개", () => expect(status(entry())).toBe("공개"));
  it("정적 1건이면 model이 ok여도 승인 필요", () => {
    expect(status(entry({ hits: [{ file: "a", line: 1, rule: "credential" }] }))).toBe("승인 필요");
  });
  it("거부가 하나라도 있으면 거부", () => expect(status(entry({ model: model({ injection: "거부" }) }))).toBe("거부"));
  it("model이 없으면 검토 없음", () => expect(status(entry({ model: null }))).toBe("검토 없음"));
  it("해시가 다르면 검토 없음", () =>
    expect(status(entry({ model: model({ packageSha256: "x" }) }))).toBe("검토 없음"));
  it("라이선스가 없으면 라이선스 없음", () => expect(status(entry({ license: null }))).toBe("라이선스 없음"));
  it("blocked면 공개 불가", () => expect(status(entry({ blocked: "심볼릭 링크", model: null }))).toBe("공개 불가"));
  it("주의는 창업자 승인이 있어야 공개", () => {
    const e = entry({ model: model({ exfiltration: "주의" }) });
    expect(status(e)).toBe("승인 필요");
    expect(status({ ...e, founderApproval: { sha256: "h1", verdicts: verdictKey(e) } })).toBe("공개");
  });
  it("승인 뒤 판정이나 해시가 바뀌면 다시 승인 필요", () => {
    const e = entry({ model: model({ exfiltration: "주의" }) });
    const approval = { sha256: "h1", verdicts: verdictKey(e) };
    const changed = { ...e, model: model({ exfiltration: "주의", injection: "주의" }) };
    expect(status({ ...changed, founderApproval: approval })).toBe("승인 필요");
    expect(status({ ...e, founderApproval: { ...approval, sha256: "old" } })).toBe("승인 필요");
  });
  it("ok였다가 재검토로 주의가 된 항목은 승인 필요", () => {
    const first = entry();
    const approval = { sha256: "h1", verdicts: verdictKey(first) };
    expect(status({ ...first, model: model({ credential: "주의" }), founderApproval: approval })).toBe("승인 필요");
  });
});

describe("decide 알 수 없는 판정", () => {
  it.each(["Ok", "caution", "reject", "거부 ", undefined])("판정 %s는 검토 없음", (v) => {
    const bad = model({ credential: v as never });
    expect(status(entry({ model: bad }))).toBe("검토 없음");
  });
});

describe("renderTable", () => {
  it("승인 필요 줄을 맨 위에 둔다", () => {
    const md = renderTable([entry({ id: "aaa-ok" }), entry({ id: "zzz-need", model: model({ credential: "주의" }) })]);
    expect(md.indexOf("zzz-need")).toBeGreaterThan(-1);
    expect(md.indexOf("zzz-need")).toBeLessThan(md.indexOf("aaa-ok"));
  });
});
