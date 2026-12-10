import { describe, expect, it } from "vitest";
import { COLS, ROWS, levelBars, numberRows, scoreFace, titleCells } from "../src/games/common";

const at = (cells: string, r: number, c: number) => cells[r * COLS + c];

describe("titleCells", () => {
  const bg = "4".repeat(COLS * ROWS);

  it("배경 위에 흰 글자를 얹고, 글자 둘레 두 칸은 꺼서 검은 테두리를 딴다", () => {
    const out = titleCells(bg, ["T"]);
    expect(out).toHaveLength(COLS * ROWS);
    // T: 윗줄 가로 3칸. 한 줄이라 세로 가운데(5줄 글자가 3 ~ 7줄)에 선다
    const top = Math.floor((ROWS - 5) / 2);
    const left = Math.floor((COLS - 3) / 2);
    for (let c = 0; c < 3; c++) expect(at(out, top, left + c)).toBe("w");
    expect(at(out, top + 4, left + 1)).toBe("w"); // 기둥 끝
    expect(at(out, top, left - 1)).toBe("."); // 테두리: 왼쪽 옆
    expect(at(out, top - 1, left + 1)).toBe("."); // 위
    expect(at(out, top - 1, left - 1)).toBe("."); // 비스듬히
    expect(at(out, top + 1, left)).toBe("."); // 글자 안쪽 빈칸도 둘레라서 꺼진다
    expect(at(out, top - 2, left - 2)).toBe("."); // 두 칸째까지 꺼진다
    expect(at(out, top - 3, left + 1)).toBe("4"); // 테두리 밖은 배경 그대로
    expect(at(out, top + 7, left + 1)).toBe("4");
    expect(at(out, 0, 0)).toBe("4");
  });

  it("영문 대문자를 줄마다 가운데에 쓰고, 여러 줄이어도 위아래 테두리가 겹치지 않는다", () => {
    const out = titleCells(bg, ["BREAK", "OUT"]);
    const whites = [...out].filter((x) => x === "w").length;
    expect(whites).toBeGreaterThan(30);
    // 두 줄 사이 빈 줄 4개 가운데는 글자도 배경도 아닌 꺼진 칸
    const top = Math.floor((ROWS - (2 * 5 + 4)) / 2);
    const gapRow = top + 5 + 1;
    expect([...out.slice(gapRow * COLS, (gapRow + 1) * COLS)].every((x) => x !== "w")).toBe(true);
    // 좌우 가운데 맞춤: 첫 줄은 5글자(19칸)
    const row = out.slice(top * COLS, (top + 1) * COLS);
    expect(row.indexOf("w")).toBeGreaterThanOrEqual(2);
    expect(row.lastIndexOf("w")).toBeLessThanOrEqual(COLS - 3);
  });

  it("소문자도 대문자로 읽고, 모르는 글자는 빈칸으로 둔다", () => {
    expect(titleCells(bg, ["dodge"])).toBe(titleCells(bg, ["DODGE"]));
    expect(titleCells(bg, ["?"])).not.toContain("w");
  });

  it("글자가 없으면(빈 줄) 배경이 그대로다", () => {
    expect(titleCells(bg, [""])).toBe(bg);
  });
});

describe("numberRows · scoreFace · levelBars", () => {
  it("숫자는 8줄 도안이고 두 자리까지, 99를 넘으면 99", () => {
    expect(numberRows(5)).toHaveLength(8);
    expect(numberRows(150)).toEqual(numberRows(99));
    expect(numberRows(-3)).toEqual(numberRows(0));
  });

  it("윗면: 시작 화면은 최고 기록, 하는 중은 점수, 끝은 점수(기록을 넘으면 깜빡임)", () => {
    expect(scoreFace({ over: false, fresh: true, score: 0 }, 8, false)).toMatchObject({
      color: "#FFD23D",
      blink: false,
    });
    expect(scoreFace({ over: false, fresh: false, score: 3 }, 8, false)).toMatchObject({ color: "#FFFFFF" });
    expect(scoreFace({ over: true, fresh: false, score: 9 }, 8, true)).toMatchObject({ color: "#FFD23D", blink: true });
  });

  it("난이도 칸 묶음은 맨 윗줄에 쉬움 1 · 보통 2 · 어려움 3개", () => {
    const grid = Array.from({ length: ROWS }, () => Array<string>(COLS).fill("."));
    levelBars(grid, 2, "2");
    expect(grid[0]!.join("").slice(0, 15)).toBe("2222.2222.2222.");
  });
});
