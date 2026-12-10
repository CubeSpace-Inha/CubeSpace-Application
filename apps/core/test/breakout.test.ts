import { describe, expect, it } from "vitest";
import { COLS, ROWS, cells, newGame, paddleAt, step, tap, topFace } from "../src/games/breakout";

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
    expect(g.fresh).toBe(false);
    expect(g.vx).toBeGreaterThan(0);
    expect(g.vy).toBeLessThan(0);
  });

  it("벽돌에 맞으면 벽돌이 사라지고 점수가 오르며 공이 튕겨 내려간다", () => {
    const g = newGame();
    g.fresh = false;
    g.bx = 4.2;
    g.by = 4.9;
    g.vx = 0;
    g.vy = -0.32;
    step(g, p);
    expect(g.bricks[3]![2]).toBe(false);
    expect(g.score).toBe(1);
    expect(g.vy).toBeGreaterThan(0);
  });

  it("패들에 맞으면 위로 튕기고, 놓치면 바로 끝난다", () => {
    const g = newGame();
    g.fresh = false;
    g.bx = p.c + 0.5;
    g.by = p.row - 0.1;
    g.vx = 0;
    g.vy = 0.32;
    step(g, p);
    expect(g.vy).toBeLessThan(0);
    expect(g.over).toBe(false);
    g.bx = 1;
    g.by = p.row + 1;
    g.vx = 0;
    g.vy = 0.32;
    step(g, p);
    expect(g.over).toBe(true);
  });

  it("끝난 판은 움직이지 않고, 한 번 두드리면 준비 화면으로 돌아간다", () => {
    let g = newGame();
    g.fresh = false;
    g.over = true;
    g.score = 7;
    const ball = [g.bx, g.by];
    step(g, p);
    expect([g.bx, g.by]).toEqual(ball);
    expect(topFace(g, 3).glyph).toHaveLength(8);
    g = tap(g, () => 0);
    expect(g).toMatchObject({ over: false, score: 0, fresh: true });
  });

  it("벽돌을 모두 깨면 다시 채운다", () => {
    const g = newGame();
    g.bricks = g.bricks.map((row) => row.map(() => false));
    g.bricks[0]![0] = true;
    g.fresh = false;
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
    expect(c.slice(COLS + 1, COLS + 10)).toBe("222232222"); // 준비 화면: 난이도 칸이 첫 벽돌 줄 위에
    expect(c.slice(2 * COLS, 3 * COLS)).toBe("44".repeat(12));
    expect(c.slice(p.row * COLS + p.c - 2, p.row * COLS + p.c + 2)).toBe("2222");
    expect(at(g, p)).toBe("w");
    expect(cells(g, null).slice(2 * COLS)).not.toMatch(/[2w]/);
  });

  it("윗면: 준비 화면은 최고 기록, 하는 중은 지금 점수, 끝은 점수(기록을 넘으면 깜빡임)", () => {
    const g = newGame();
    expect(topFace(g, 7)).toMatchObject({ color: "#FFD23D", blink: false });
    g.fresh = false;
    g.score = 4;
    expect(topFace(g, 7)).toMatchObject({ color: "#FFFFFF", blink: false });
    expect(topFace(g, 7).glyph).toHaveLength(8);
    g.over = true;
    expect(topFace(g, 7, true)).toMatchObject({ color: "#FFD23D", blink: true });
  });
});

describe("난이도", () => {
  it("쉬움은 패들 6칸, 어려움은 패들 3칸이고 공이 더 빠르다", () => {
    const p = paddleAt([100, 120]);
    const [easy, hard] = [0, 2].map((lv) => newGame(lv));
    expect(cells(easy!, p).slice(p.row * COLS, (p.row + 1) * COLS)).toContain("222222");
    expect(
      cells(hard!, p)
        .slice(p.row * COLS, (p.row + 1) * COLS)
        .match(/2/g),
    ).toHaveLength(3);
    tap(easy!, () => 0.9);
    tap(hard!, () => 0.9);
    expect(Math.abs(hard!.vy)).toBeGreaterThan(Math.abs(easy!.vy));
  });

  it("모르는 난이도는 보통으로 읽고, 준비 화면 둘째 줄에 난이도를 칸 묶음으로 보인다", () => {
    expect(newGame(9).level).toBe(1);
    expect(cells(newGame(0), null).slice(COLS + 1, COLS + 5)).toBe("2222");
    expect(cells(newGame(0), null).slice(COLS + 5, COLS + 6)).toBe("3");
    expect(cells(newGame(2), null).slice(COLS + 1, COLS + 15)).toBe("2222" + "3" + "2222" + "3" + "2222");
    const g = newGame(1);
    tap(g, () => 0);
    expect(cells(g, null).slice(COLS, COLS * 2)).toBe("3".repeat(COLS)); // 쏜 뒤에는 난이도 칸이 사라지고 벽돌만 보인다
  });

  it("끝난 판을 두드리면 같은 난이도의 준비 화면으로 돌아간다", () => {
    const g = newGame(2);
    g.over = true;
    g.fresh = false;
    expect(tap(g, () => 0)).toMatchObject({ level: 2, fresh: true, over: false });
  });
});

describe("게임 목록", () => {
  it("core의 게임 목록은 protocol PAD_GAMES와 같은 순서 · 같은 id다", async () => {
    const { GAMES } = await import("../src/games");
    const { PAD_GAMES } = await import("@cubespace/protocol");
    expect(GAMES.map((g) => g.id)).toEqual(PAD_GAMES.map((g) => g.id));
    expect(GAMES.map((g) => g.id)).toEqual(["breakout", "dodge"]); // 2번째 게임은 피하기
  });
});
