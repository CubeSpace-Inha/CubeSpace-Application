import { expect, it } from "vitest";
import { reviewItems } from "../src/presetWorkflow";

it("reviewItems는 옛 글자 배열을 답이 필요함으로 바꾼다", () => {
  expect(reviewItems(["a"])).toEqual([{ text: "a", kind: "ask" }]);
});

it("빈 질문은 뺀다", () => {
  expect(reviewItems([{ text: "b", kind: "apply", question: "" }])).toEqual([{ text: "b", kind: "apply" }]);
});

it("빈 글과 모르는 kind를 다룬다", () => {
  expect(reviewItems(["  ", { text: "", kind: "apply" }, { text: "c", kind: "zzz", question: "왜?" }])).toEqual([
    { text: "c", kind: "ask", question: "왜?" },
  ]);
  expect(reviewItems("없음")).toEqual([]);
});
