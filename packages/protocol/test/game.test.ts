import { describe, expect, it } from "vitest";
import { DEFAULT_GAME_LEVEL, GAME_LEVELS, PAD_GAMES, gameBestOf, gameLevelOf, withGameBest } from "../src/game";

describe("gameLevelOf", () => {
  it("0 ~ 2만 받고 그 밖의 값은 보통으로 읽는다", () => {
    expect([0, 1, 2].map(gameLevelOf)).toEqual([0, 1, 2]);
    for (const v of [-1, 3, 1.5 * 10, NaN, Infinity, "1", null, undefined])
      expect(gameLevelOf(v)).toBe(DEFAULT_GAME_LEVEL);
    expect(gameLevelOf(1.7)).toBe(1);
  });
});

describe("최고 기록", () => {
  it("모르는 게임 · 난이도 · 이상한 값은 0이다", () => {
    expect(gameBestOf(undefined, "breakout", 0)).toBe(0);
    expect(gameBestOf({}, "breakout", 0)).toBe(0);
    expect(gameBestOf({ breakout: [4, -2, Number.NaN] }, "breakout", 1)).toBe(0);
    expect(gameBestOf({ breakout: [4, -2, Number.NaN] }, "breakout", 2)).toBe(0);
    expect(gameBestOf({ breakout: [4, 6, 9] }, "breakout", 2)).toBe(9);
  });

  it("withGameBest는 기록보다 높을 때만 그 난이도 칸을 올리고, 원래 값은 건드리지 않는다", () => {
    const before = { breakout: [3, 5, 8], other: [1, 1, 1] };
    const up = withGameBest(before, "breakout", 1, 9);
    expect(up).toEqual({ breakout: [3, 9, 8], other: [1, 1, 1] });
    expect(before.breakout).toEqual([3, 5, 8]);
    expect(withGameBest(before, "breakout", 1, 5)).toEqual(before);
    expect(withGameBest(undefined, "breakout", 2, 4)).toEqual({ breakout: [0, 0, 4] });
    expect(withGameBest({}, "breakout", 0, 0)).toEqual({});
  });

  it("난이도는 셋이고 게임 id는 겹치지 않는다", () => {
    expect(GAME_LEVELS).toHaveLength(3);
    expect(new Set(PAD_GAMES.map((g) => g.id)).size).toBe(PAD_GAMES.length);
  });
});
