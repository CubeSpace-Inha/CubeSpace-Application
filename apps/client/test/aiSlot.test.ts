import { expect, test } from "vitest";
import { parseAiSlot } from "../src/renderer/model/aiSlot";

test("0~5 정수만 슬롯이다", () => {
  expect([0, 1, 2, 3, 4, 5].map((n) => parseAiSlot(String(n)))).toEqual([0, 1, 2, 3, 4, 5]);
});

test("없음 · 글자 · 소수 · 범위 밖 · 음수 · 빈 글은 null", () => {
  for (const v of [null, "", "abc", "1.5", "7", "-1", "01", " 1", "1 "]) expect(parseAiSlot(v)).toBeNull();
});
