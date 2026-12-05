import { expect, it } from "vitest";
import { planText } from "../src/renderer/model/planText";

it("요금제 첫 글자를 대문자로 쓴다", () => {
  expect(planText("plus")).toBe("Plus 요금제로 연결됐어요");
  expect(planText("pro")).toBe("Pro 요금제로 연결됐어요");
});

it("요금제가 없으면 요금제 말 없이 쓴다", () => {
  expect(planText(null)).toBe("연결됐어요");
});
