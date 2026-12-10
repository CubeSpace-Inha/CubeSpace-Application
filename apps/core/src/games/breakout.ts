import { DEFAULT_GAME_LEVEL, PAD_H, PAD_W, gameLevelOf, type Xy } from "@cubespace/protocol";
import { COLS, ROWS, clamp, levelBars, scoreFace } from "./common";
import type { Face, PadGame } from "./types";

export { COLS, ROWS };

// 패드 게임(벽돌깨기). 규칙만 담은 순수 코드이고, 시간은 padLink가 일정 간격으로 step을 불러 흘린다.
// 패드 LED 24 × 16칸을 화면으로 쓴다. 큐브가 덮은 칸은 안 보이므로 패들은 큐브 바로 위 줄에 그린다.

const BRICK_ROWS = 4;
const BRICKS_PER_ROW = COLS / 2;
const BRICK_COLOR = ["3", "4", "6", "5"]; // 패드 고정색(분홍 · 주황 · 노랑 · 초록)
const PADDLE_COLOR = "2"; // 하늘
const BALL = "w";
const MIN_PADDLE_ROW = 6;

// 난이도(GAME_LEVELS 순서): 어려울수록 패들이 좁고 공이 빠르다. 목숨은 없다: 공을 한 번 놓치면 끝
const TUNING = [
  { width: 6, speed: 0.26 },
  { width: 4, speed: 0.32 },
  { width: 3, speed: 0.42 },
] as const;
// 패들이 덮는 열: 가운데 열에서 왼쪽으로 lo칸, 모두 w칸
const reach = (level: number) => {
  const w = TUNING[level]!.width;
  return { lo: Math.floor(w / 2), w };
};

export type Paddle = { c: number; row: number }; // 패들 줄이 시작하는 칸 기준 가운데 열 · 줄

export type Breakout = {
  level: number; // 난이도(GAME_LEVELS 번호)
  fresh: boolean; // 아직 쏘지 않았다: 공이 패들에 붙어 있고, 최고 기록과 난이도를 보이는 준비 화면
  bricks: boolean[][];
  score: number;
  over: boolean;
  bx: number;
  by: number;
  vx: number;
  vy: number;
};

const fullBricks = () => Array.from({ length: BRICK_ROWS }, () => Array<boolean>(BRICKS_PER_ROW).fill(true));

export function newGame(level = DEFAULT_GAME_LEVEL): Breakout {
  const lv = gameLevelOf(level);
  return {
    level: lv,
    fresh: true,
    bricks: fullBricks(),
    score: 0,
    over: false,
    bx: COLS / 2,
    by: ROWS - 3,
    vx: 0,
    vy: -TUNING[lv]!.speed,
  };
}

// 패드 위 자리(mm)를 패들 칸으로: 큐브(4 × 4칸)의 바로 위 줄
export function paddleAt([x, y]: [number, number]): Paddle {
  const c = Math.max(0, Math.min(COLS - 1, Math.floor((x / PAD_W) * COLS)));
  const r = Math.max(0, Math.min(ROWS - 1, Math.floor((y / PAD_H) * ROWS)));
  return { c, row: Math.max(MIN_PADDLE_ROW, Math.min(ROWS - 1, r - 3)) };
}

// 한 번 두드림: 끝났으면 새 판, 기다리는 중이면 발사. rand는 0 이상 1 미만
export function tap(g: Breakout, rand: () => number): Breakout {
  if (g.over) return newGame(g.level);
  if (g.fresh) {
    const speed = TUNING[g.level]!.speed;
    g.fresh = false;
    g.vx = (rand() < 0.5 ? -1 : 1) * (0.12 + rand() * 0.13) * (speed / 0.32);
    g.vy = -speed;
  }
  return g;
}

// 반 틱(50 ms)만큼 물리를 움직인다
export function step(g: Breakout, p: Paddle): void {
  if (g.over) return;
  if (g.fresh) {
    g.bx = p.c + 0.5;
    g.by = p.row - 0.5;
    return;
  }
  let nx = g.bx + g.vx;
  let ny = g.by + g.vy;
  if (nx < 0) {
    nx = -nx;
    g.vx *= -1;
  }
  if (nx >= COLS) {
    nx = 2 * COLS - nx - 0.01;
    g.vx *= -1;
  }
  if (ny < 0) {
    ny = -ny;
    g.vy *= -1;
  }
  const r = Math.floor(ny);
  const c = Math.floor(nx);
  if (r >= 1 && r <= BRICK_ROWS && g.bricks[r - 1]![c >> 1]) {
    g.bricks[r - 1]![c >> 1] = false;
    g.vy *= -1;
    ny = g.by;
    g.score++;
    if (g.bricks.every((row) => row.every((b) => !b))) g.bricks = fullBricks();
  }
  const { lo, w } = reach(g.level);
  if (g.vy > 0 && ny >= p.row && g.by < p.row && c >= p.c - lo && c <= p.c - lo + w - 1) {
    ny = 2 * p.row - ny;
    g.vy = -Math.abs(g.vy);
    g.vx = clamp(g.vx + (nx - (p.c + 0.5)) * 0.09, -0.45, 0.45);
  } else if (ny > p.row + 1.2 || ny >= ROWS) {
    g.over = true; // 놓치면 끝
  }
  g.bx = nx;
  g.by = ny;
}

// 패드 그림 한 판(24 × 16, 행 우선, 칸마다 한 글자). paddle이 없으면(큐브가 패드 밖) 패들과 공은 그리지 않는다
export function cells(g: Breakout, p: Paddle | null): string {
  const grid = Array.from({ length: ROWS }, () => Array<string>(COLS).fill("."));
  g.bricks.forEach((row, i) =>
    row.forEach((b, j) => {
      if (!b) return;
      grid[i + 1]![j * 2] = BRICK_COLOR[i]!;
      grid[i + 1]![j * 2 + 1] = BRICK_COLOR[i]!;
    }),
  );
  if (p && !g.over) {
    const { lo, w } = reach(g.level);
    for (let c = p.c - lo; c < p.c - lo + w; c++) if (c >= 0 && c < COLS) grid[p.row]![c] = PADDLE_COLOR;
    const bc = Math.floor(g.bx);
    const br = Math.floor(g.by);
    if (bc >= 0 && bc < COLS && br >= 0 && br < ROWS) grid[br]![bc] = BALL;
  }
  // 준비 화면: 맨 윗줄에 난이도를 칸 묶음(쉬움 1 · 보통 2 · 어려움 3개)으로 보인다
  if (g.fresh) levelBars(grid, g.level, PADDLE_COLOR);
  return grid.map((row) => row.join("")).join("");
}

// 큐브 윗면(8 × 8): 준비 화면 = 최고 기록(두 자리), 하는 중 = 지금 점수, 끝 = 점수(최고 기록을 넘으면 깜빡임)
// best = 이 난이도의 최고 기록, newBest = 이번 판이 그 기록을 넘었다(점수가 깜빡인다)
export const topFace = (g: Breakout, best = 0, newBest = false): Face => scoreFace(g, best, newBest);

// 게임 틀(types.ts)에 맞춘 벽돌깨기. 큐브 자리(mm)에서 패들을 정하고, 한 틱에 물리를 두 번 돌린다
const previewGame = () => {
  const g = newGame();
  g.fresh = false;
  g.bx = 12;
  g.by = 8;
  return cells(g, { c: 12, row: 11 });
};

export const breakout: PadGame = {
  id: "breakout",
  title: ["BREAK", "OUT"],
  preview: previewGame(),
  start(level) {
    let g = newGame(level);
    return {
      level: g.level,
      tap(n) {
        g = n === 1 ? tap(g, Math.random) : newGame(g.level);
      },
      step(xy: Xy | null) {
        if (!xy) return;
        const p = paddleAt(xy);
        step(g, p);
        step(g, p);
      },
      cells: (xy) => cells(g, xy && paddleAt(xy)),
      face: (best, newBest) => topFace(g, best, newBest),
      score: () => g.score,
      over: () => g.over,
      fresh: () => g.fresh,
    };
  },
};
