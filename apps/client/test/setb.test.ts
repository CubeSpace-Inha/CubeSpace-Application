import { USAGE_SAMPLES } from "@cubespace/protocol";
import { expect, test } from "vitest";
import {
  addCheck,
  addPri,
  addRow,
  callCount,
  draftSteps,
  finish,
  moveRow,
  removePri,
  removeRow,
  renameRow,
  sampleFor,
  startEdit,
} from "../src/renderer/model/setb";

const DEV = "React와 TypeScript로 만드는 웹 앱 개발";
test("견본은 용도 글이 정확히 같을 때만", () => {
  expect(sampleFor(` ${DEV} `)).toBe("dev");
  expect(sampleFor("게임 만들기")).toBeNull();
});
test("초안 단계는 요구 카드 + 틀의 단계 수", () =>
  expect(draftSteps("dev")).toEqual([
    "요구 카드 · 태도 제안",
    "기획(읽기) 초안",
    "설계(읽기) 초안",
    "구현(쓰기) 초안",
    "검토(읽기) 초안",
  ]));
test("바꾼 것이 없으면 완성 호출 0번, 초안 문장 그대로", () => {
  const e = startEdit("dev", DEV);
  expect(callCount(e)).toBe(0);
  const { stages, unapplied } = finish(e);
  expect(unapplied).toEqual([]);
  expect(stages.map((s) => s.key)).toEqual(["plan", "design", "implement", "review"]);
  expect(stages[0]!.md).toContain("1. " + USAGE_SAMPLES.dev.stages[0]!.tasks[0]!.text);
  expect(stages[2]!.provider).toBe("codex");
});
test("태도를 빼면 그 태도에서 나온 할 일도 빠지고, 모든 단계가 완성 대상이 된다", () => {
  const e0 = startEdit("dev", DEV);
  const n = e0.stages.flatMap((s) => s.rows).filter((r) => r.from === "타입 안전성").length;
  const { edit, removed } = removePri(e0, "타입 안전성");
  expect(removed).toBe(n);
  expect(edit.stages.flatMap((s) => s.rows).some((r) => r.from === "타입 안전성")).toBe(false);
  expect(callCount(edit)).toBe(4);
  // 원본은 바뀌지 않는다
  expect(e0.stages.flatMap((s) => s.rows).some((r) => r.from === "타입 안전성")).toBe(true);
});
test("고친 키워드는 한 줄 흉내로, 지킬 수 없는 말은 반영 못 함으로", () => {
  let e = renameRow(startEdit("dev", DEV), 0, 0, "범위 좁히기");
  e = addRow(e, 1, "천천히 하기");
  expect(callCount(e)).toBe(2);
  const { stages, unapplied } = finish(e);
  expect(stages[0]!.md).toContain("1. ‘범위 좁히기’를 이 단계에서 하고, 한 내용을 결과에 적는다.");
  expect(unapplied.map((u) => u.kw)).toEqual(["천천히 하기"]);
  expect(stages[1]!.md).not.toContain("천천히");
});
test("점검 항목은 쓰기 단계의 할 일과 검토 단계의 하지 말 것에 들어간다", () => {
  const { stages } = finish(addCheck(startEdit("dev", DEV), "빌드 통과 확인"));
  expect(stages[2]!.md).toContain("‘빌드 통과 확인’를 확인하고 결과에 적는다.");
  expect(stages[3]!.md).toContain("- ‘빌드 통과 확인’의 근거 없이 통과로 적지 않는다.");
  expect(stages[0]!.md).not.toContain("빌드 통과 확인");
});
test("빈 글 · 같은 이름 태도는 더하지 않는다", () => {
  const e = startEdit("dev", DEV);
  expect(addPri(e, "  ").pri).toEqual(e.pri);
  expect(addPri(e, e.pri[0]!.n).pri).toEqual(e.pri);
});
test("이름을 되돌리면 그대로, 새 줄은 새로로 남는다", () => {
  const e0 = startEdit("dev", DEV);
  const orig = e0.stages[0]!.rows[0]!.kw;
  const e1 = renameRow(e0, 0, 0, "다른 말");
  expect(e1.stages[0]!.rows[0]!.mark).toBe("고침");
  expect(renameRow(e1, 0, 0, orig).stages[0]!.rows[0]!.mark).toBe("그대로");
  const e2 = renameRow(addRow(e0, 0, "새 일"), 0, e0.stages[0]!.rows.length, orig);
  expect(e2.stages[0]!.rows.at(-1)!.mark).toBe("새로");
});
test("줄 옮기기 · 지우기는 순서만 바꿔 완성 호출을 늘리지 않는다", () => {
  const e0 = startEdit("dev", DEV);
  const [a, b] = e0.stages[0]!.rows;
  const e1 = moveRow(e0, 0, 0, 1);
  expect(e1.stages[0]!.rows.slice(0, 2)).toEqual([b, a]);
  expect(moveRow(e0, 0, 0, -1)).toEqual(e0);
  expect(removeRow(e0, 0, 0).stages[0]!.rows[0]).toEqual(b);
  expect(callCount(e1)).toBe(0);
});
