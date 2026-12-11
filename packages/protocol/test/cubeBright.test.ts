import { describe, expect, it } from "vitest";
import { CUBE_BRIGHT_STEPS, cubeBrightPct, cubeBrightStep } from "../src/pad";
import { DEFAULT_PREFS } from "../src/usage";

describe("큐브 윗면 밝기 단계", () => {
  it("설정의 %를 가장 가까운 단계(1 ~ 8)로, 단계를 %로 바꾼다", () => {
    expect(CUBE_BRIGHT_STEPS).toBe(8);
    expect([5, 12, 13, 37, 38, 80, 100].map(cubeBrightStep)).toEqual([1, 1, 1, 3, 3, 6, 8]);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(cubeBrightPct)).toEqual([13, 25, 38, 50, 63, 75, 88, 100]);
    for (let k = 1; k <= 8; k++) expect(cubeBrightStep(cubeBrightPct(k))).toBe(k);
  });

  it("기본 밝기는 3단계다(#74)", () => {
    expect(cubeBrightStep(DEFAULT_PREFS.cubeLed)).toBe(3);
    expect(DEFAULT_PREFS.cubeLed).toBe(cubeBrightPct(3));
  });
});
