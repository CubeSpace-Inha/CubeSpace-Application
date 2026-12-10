import { describe, expect, it } from "vitest";
import { COLS, ROWS, levelBars, numberRows, scoreFace, titleCells, trimEdge } from "../src/games/common";

const at = (cells: string, r: number, c: number) => cells[r * COLS + c];

describe("titleCells", () => {
  const bg = "4".repeat(COLS * ROWS);

  it("배경 위에 흰 글자를 얹고, 글자 둘레 한 칸은 꺼서 검은 테두리를 딴다", () => {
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
    expect(at(out, top + 6, left + 1)).toBe("4"); // 테두리 밖은 배경 그대로
    expect(at(out, 0, 0)).toBe("4");
  });

  it("영문 대문자를 줄마다 가운데에 쓰고, 여러 줄이어도 위아래 테두리가 겹치지 않는다", () => {
    const out = titleCells(bg, ["BREAK", "OUT"]);
    const whites = [...out].filter((x) => x === "w").length;
    expect(whites).toBeGreaterThan(30);
    // 두 줄 사이 빈 줄 3개 가운데는 글자도 배경도 아닌 꺼진 칸
    const top = Math.floor((ROWS - (2 * 5 + 3)) / 2);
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

  it("난이도 칸 묶음은 둘째 줄에 쉬움 1 · 보통 2 · 어려움 3개", () => {
    const grid = Array.from({ length: ROWS }, () => Array<string>(COLS).fill("."));
    levelBars(grid, 2, "2");
    expect(grid[0]!.join("")).toBe(".".repeat(COLS));
    expect(grid[1]!.join("").slice(0, 16)).toBe(".2222.2222.2222.");
  });
});

describe("titleCells 화살표", () => {
  const bg = ".".repeat(COLS * ROWS);
  const row = (cells: string, r: number) => cells.slice(r * COLS, (r + 1) * COLS);
  const edges = (cells: string) => [6, 7, 8].map((r) => [row(cells, r).slice(1, 3), row(cells, r).slice(-3, -1)]);

  it("양쪽 다 갈 수 있으면 ◀ ▶가 모두 하늘색이다(오른쪽은 같은 모양을 뒤집은 것)", () => {
    expect(edges(titleCells(bg, ["BRICK"], { prev: true, next: true }))).toEqual([
      [".2", "2."],
      ["22", "22"],
      [".2", "2."],
    ]);
  });

  it("못 가는 쪽 화살표는 어두운 보라색(1)이다", () => {
    expect(edges(titleCells(bg, ["BRICK"], { prev: false, next: true }))).toEqual([
      [".1", "2."],
      ["11", "22"],
      [".1", "2."],
    ]);
    expect(edges(titleCells(bg, ["BRICK"], { prev: true, next: false }))).toEqual([
      [".2", "1."],
      ["22", "11"],
      [".2", "1."],
    ]);
  });

  it("nav가 없으면 화살표를 그리지 않는다", () => {
    expect(titleCells(bg, ["BRICK"])).not.toMatch(/[12]/);
  });

  it("한 글자 줄(DODGE)에서도 화살표가 글자 모양을 지우지 않는다", () => {
    const off = titleCells(bg, ["DODGE"]);
    const on = titleCells(bg, ["DODGE"], { prev: true, next: true });
    const diff = [...on].filter((x, i) => x !== off[i]);
    expect(diff.every((x) => x === "2" || x === "w" || x === ".")).toBe(true);
    expect(on).toContain("w");
  });
});

describe("trimEdge", () => {
  it("맨 바깥 한 줄(위 · 아래 · 양옆)을 끄고 안쪽은 그대로 둔다", () => {
    const out = trimEdge("3".repeat(COLS * ROWS));
    const at = (x: number, y: number) => out[y * COLS + x];
    expect([at(0, 5), at(COLS - 1, 5), at(5, 0), at(5, ROWS - 1)]).toEqual([".", ".", ".", "."]);
    expect([at(1, 1), at(COLS - 2, ROWS - 2)]).toEqual(["3", "3"]);
    expect(out).toHaveLength(COLS * ROWS);
  });
});
