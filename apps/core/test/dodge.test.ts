import { describe, expect, it } from "vitest";
import { COLS, ROWS } from "../src/games/common";
import { cells, dodge, footprint, newGame, step, tap, topFace } from "../src/games/dodge";

const XY: [number, number] = [100, 110]; // 아래쪽 가운데
const never = () => 0.99; // 불빛이 나오지 않는다
const always = () => 0; // 매 틱 나오고 0열

describe("피하기", () => {
  it("큐브가 덮는 칸: 큐브 하나는 가로 · 세로 4칸쯤이다", () => {
    const f = footprint(XY);
    expect(f.c1 - f.c0 + 1).toBeGreaterThanOrEqual(4);
    expect(f.c1 - f.c0 + 1).toBeLessThanOrEqual(5);
    expect(f.r1 - f.r0 + 1).toBeGreaterThanOrEqual(4);
  });

  it("시작 전에는 움직이지 않고, 두드리면 시작한다. 큐브가 패드 밖이면 멈춰 선다", () => {
    const g = newGame();
    step(g, XY, always);
    expect(g.drops).toHaveLength(0);
    tap(g);
    expect(g.fresh).toBe(false);
    step(g, null, always);
    expect(g.t).toBe(0);
    step(g, XY, always);
    expect(g.t).toBe(1);
    expect(g.drops).toHaveLength(1);
  });

  it("버틴 시간이 초로 점수가 된다(20틱 = 1초)", () => {
    const g = newGame();
    tap(g);
    for (let i = 0; i < 45; i++) step(g, XY, never);
    expect(g.score).toBe(2);
    expect(g.over).toBe(false);
  });

  it("큐브가 덮은 칸에 불빛이 닿으면 바로 끝난다. 다른 열이면 지나간다", () => {
    const f = footprint(XY);
    const hit = newGame();
    tap(hit);
    hit.drops = [{ c: f.c0, y: f.r0 - 0.1, v: 0.3 }];
    step(hit, XY, never);
    expect(hit.over).toBe(true);
    const miss = newGame();
    tap(miss);
    miss.drops = [{ c: f.c1 + 2, y: f.r0 - 0.1, v: 0.3 }];
    for (let i = 0; i < 20; i++) step(miss, XY, never);
    expect(miss.over).toBe(false);
    expect(miss.drops).toHaveLength(0); // 아래로 지나가면 사라진다
  });

  it("아주 빠른 불빛도 큐브를 건너뛰지 않는다", () => {
    const f = footprint(XY);
    const g = newGame(2);
    tap(g);
    g.drops = [{ c: f.c0, y: f.r0 - 1.4, v: 5 }]; // 한 틱에 최대 0.9칸으로 제한
    for (let i = 0; i < 6; i++) step(g, XY, never);
    expect(g.over).toBe(true);
  });

  it("끝난 판은 멈추고, 한 번 두드리면 같은 난이도의 준비 화면으로 돌아간다", () => {
    let g = newGame(2);
    tap(g);
    g.over = true;
    g.score = 12;
    const t = g.t;
    step(g, XY, always);
    expect(g.t).toBe(t);
    g = tap(g);
    expect(g).toMatchObject({ level: 2, fresh: true, over: false, score: 0, drops: [] });
  });

  it("어려울수록 불빛이 더 자주 나온다", () => {
    const count = (level: number) => {
      const g = newGame(level);
      tap(g);
      let n = 0;
      let seed = 1;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 100; i++) {
        const before = g.drops.length;
        step(g, [100, 5], rand); // 큐브가 위쪽 끝에 있어도 상관없다: 세는 것은 나온 개수
        n += Math.max(0, g.drops.length - before);
        g.over = false;
      }
      return n;
    };
    expect(count(0)).toBeLessThan(count(2));
  });

  it("쉬움은 보통보다 불빛이 확실히 덜 나오고 느리게 떨어진다(#71)", () => {
    const run = (level: number) => {
      const g = newGame(level);
      tap(g);
      let n = 0;
      let seed = 7;
      let fastest = 0;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 600; i++) {
        // 30초
        const before = g.drops.length;
        step(g, [100, 5], rand);
        n += Math.max(0, g.drops.length - before);
        fastest = Math.max(fastest, ...g.drops.map((d) => d.v));
        g.over = false;
      }
      return { n, fastest };
    };
    const easy = run(0);
    const normal = run(1);
    expect(easy.n).toBeLessThan(normal.n * 0.5);
    expect(easy.fastest).toBeLessThan(normal.fastest * 0.7);
  });

  it("패드 그림: 불빛은 주황, 시작 화면에는 난이도 칸 묶음", () => {
    const g = newGame(1);
    expect(cells(g)).toHaveLength(COLS * ROWS);
    expect(cells(g).slice(0, 15)).toBe("2222.2222......");
    tap(g);
    g.drops = [{ c: 5, y: 3.4, v: 0 }];
    const c = cells(g);
    expect(c[3 * COLS + 5]).toBe("4");
    expect(c.slice(0, COLS)).toBe(".".repeat(COLS));
  });

  it("윗면: 준비 화면은 최고 기록, 하는 중은 점수, 끝은 기록을 넘으면 깜빡인다", () => {
    const g = newGame();
    expect(topFace(g, 5).color).toBe("#FFD23D");
    tap(g);
    expect(topFace(g, 5).color).toBe("#FFFFFF");
    g.over = true;
    expect(topFace(g, 5, true).blink).toBe(true);
  });

  it("게임 틀: 두 번 흘려 한 틱, 한 번 두드림이 시작, 세 번이 처음부터", () => {
    const run = dodge.start(1);
    expect(run.fresh()).toBe(true);
    run.step(XY);
    expect(run.score()).toBe(0);
    run.tap(1);
    expect(run.fresh()).toBe(false);
    run.tap(3);
    expect(run.fresh()).toBe(true);
    expect(dodge.title).toEqual(["DODGE"]);
    expect(dodge.preview).toHaveLength(COLS * ROWS);
  });
});
