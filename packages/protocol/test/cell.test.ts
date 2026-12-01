import { expect, it } from "vitest";
import { aiCell, cellOf, isAiCell } from "../src";

it("AI 칸의 열쇠는 ai:<mac4>다", () => {
  expect(aiCell("A2:F1")).toBe("ai:A2:F1");
  expect(isAiCell("ai:A2:F1")).toBe(true);
  expect(isAiCell("w1")).toBe(false);
  expect(isAiCell("123456")).toBe(false);
});

it("큐브의 칸 열쇠: 창 모드는 맡은 창 id(없으면 null), AI 모드는 기억한 창과 상관없이 ai:<mac4>", () => {
  expect(cellOf({ mode: "window", mac4: "A2:F0", window: "w1" })).toBe("w1");
  expect(cellOf({ mode: "window", mac4: "A2:F0", window: null })).toBeNull();
  expect(cellOf({ mode: "ai", mac4: "A2:F0", window: "w1" })).toBe("ai:A2:F0");
  expect(cellOf({ mode: "ai", mac4: "A2:F0", window: null })).toBe("ai:A2:F0");
});
