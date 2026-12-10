import { describe, expect, it } from "vitest";
import { COLS, ROWS, cells, newGame, paddleAt, step, tap, topFace } from "../src/game";

const at = (g: ReturnType<typeof newGame>, p: ReturnType<typeof paddleAt>) =>
  cells(g, p)[Math.floor(g.by) * COLS + Math.floor(g.bx)];

describe("paddleAt", () => {
  it("큐브 바로 위 줄이 패들 줄이고, 너무 위면 6줄에 둔다", () => {
    expect(paddleAt([100, 120])).toEqual({ c: 12, row: 11 });
    expect(paddleAt([0, 10])).toEqual({ c: 0, row: 6 });
    expect(paddleAt([200, 133])).toEqual({ c: 23, row: 12 });
  });
});

describe("벽돌깨기", () => {
  const p = paddleAt([100, 120]);

  it("처음에는 공이 패들에 붙어 기다리고, 두드리면 발사한다", () => {
    const g = newGame();
    step(g, p);
    expect([g.bx, g.by]).toEqual([p.c + 0.5, p.row - 0.5]);
    tap(g, () => 0.9);
    expect(g.hold).toBe(false);
    expect(g.vx).toBeGreaterThan(0);
    expect(g.vy).toBeLessThan(0);
  });

  it("벽돌에 맞으면 벽돌이 사라지고 점수가 오르며 공이 튕겨 내려간다", () => {
    const g = newGame();
    g.hold = false;
    g.bx = 4.2;
    g.by = 4.9;
    g.vx = 0;
    g.vy = -0.32;
    step(g, p);
    expect(g.bricks[3]![2]).toBe(false);
    expect(g.score).toBe(1);
    expect(g.vy).toBeGreaterThan(0);
  });

  it("패들에 맞으면 위로 튕기고, 놓치면 목숨이 하나 줄어 다시 붙는다", () => {
    const g = newGame();
    g.hold = false;
    g.bx = p.c + 0.5;
    g.by = p.row - 0.1;
    g.vx = 0;
    g.vy = 0.32;
    step(g, p);
    expect(g.vy).toBeLessThan(0);
    expect(g.lives).toBe(3);
    g.bx = 1;
    g.by = p.row + 1;
    g.vx = 0;
    g.vy = 0.32;
    step(g, p);
    expect(g.lives).toBe(2);
    expect(g.hold).toBe(true);
  });

  it("목숨이 다하면 끝나고, 한 번 두드리면 새 판이 시작된다", () => {
    let g = newGame();
    g.lives = 1;
    g.hold = false;
    g.bx = 1;
    g.by = p.row + 1;
    g.vx = 0;
    g.vy = 0.32;
    step(g, p);
    expect(g.over).toBe(true);
    expect(topFace(g).glyph).toHaveLength(8);
    g = tap(g, () => 0);
    expect(g).toMatchObject({ over: false, lives: 3, score: 0, hold: true });
  });

  it("벽돌을 모두 깨면 다시 채운다", () => {
    const g = newGame();
    g.bricks = g.bricks.map((row) => row.map(() => false));
    g.bricks[0]![0] = true;
    g.hold = false;
    g.bx = 0.5;
    g.by = 1.4;
    g.vx = 0;
    g.vy = -0.32;
    step(g, p);
    expect(g.bricks.every((row) => row.every(Boolean))).toBe(true);
  });

  it("그림은 24 × 16칸이고 벽돌 · 패들 · 공을 그린다. 큐브가 패드 밖이면 패들과 공은 없다", () => {
    const g = newGame();
    step(g, p);
    const c = cells(g, p);
    expect(c).toHaveLength(COLS * ROWS);
    expect(c.slice(COLS, 2 * COLS)).toBe("33".repeat(12));
    expect(c.slice(p.row * COLS + p.c - 2, p.row * COLS + p.c + 2)).toBe("2222");
    expect(at(g, p)).toBe("w");
    expect(cells(g, null)).not.toMatch(/[2w]/);
  });

  it("윗면: 기다리는 중은 재생 표시, 하는 중은 남은 목숨", () => {
    const g = newGame();
    expect(topFace(g).glyph).toHaveLength(8);
    g.hold = false;
    expect(topFace(g)).toEqual({ glyph: "3", color: "#FF6B6B" });
  });
});
