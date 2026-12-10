import { PAD_H, PAD_W } from "@cubespace/protocol";

// 패드 게임(벽돌깨기). 규칙만 담은 순수 코드이고, 시간은 padLink가 일정 간격으로 step을 불러 흘린다.
// 패드 LED 24 × 16칸을 화면으로 쓴다. 큐브가 덮은 칸은 안 보이므로 패들은 큐브 바로 위 줄에 그린다.

export const COLS = 24;
export const ROWS = 16;
const BRICK_ROWS = 4;
const BRICKS_PER_ROW = COLS / 2;
const BRICK_COLOR = ["3", "4", "6", "5"]; // 패드 고정색(분홍 · 주황 · 노랑 · 초록)
const PADDLE_COLOR = "2"; // 하늘
const BALL = "w";
const LIVES = 3;
const MIN_PADDLE_ROW = 6;

export type Paddle = { c: number; row: number }; // 패들 줄이 시작하는 칸 기준 가운데 열 · 줄

export type Breakout = {
  bricks: boolean[][];
  lives: number;
  score: number;
  hold: boolean; // 공이 패들에 붙어 발사를 기다린다
  over: boolean;
  bx: number;
  by: number;
  vx: number;
  vy: number;
};

const fullBricks = () => Array.from({ length: BRICK_ROWS }, () => Array<boolean>(BRICKS_PER_ROW).fill(true));

export function newGame(): Breakout {
  return {
    bricks: fullBricks(),
    lives: LIVES,
    score: 0,
    hold: true,
    over: false,
    bx: COLS / 2,
    by: ROWS - 3,
    vx: 0,
    vy: -0.32,
  };
}

// 패드 위 자리(mm)를 패들 칸으로: 큐브(4 × 4칸)의 바로 위 줄
export function paddleAt([x, y]: [number, number]): Paddle {
  const c = Math.max(0, Math.min(COLS - 1, Math.floor((x / PAD_W) * COLS)));
  const r = Math.max(0, Math.min(ROWS - 1, Math.floor((y / PAD_H) * ROWS)));
  return { c, row: Math.max(MIN_PADDLE_ROW, Math.min(ROWS - 1, r - 3)) };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// 한 번 두드림: 끝났으면 새 판, 기다리는 중이면 발사. rand는 0 이상 1 미만
export function tap(g: Breakout, rand: () => number): Breakout {
  if (g.over) return newGame();
  if (g.hold) {
    g.hold = false;
    g.vx = (rand() < 0.5 ? -1 : 1) * (0.12 + rand() * 0.13);
    g.vy = -0.32;
  }
  return g;
}

// 반 틱(50 ms)만큼 물리를 움직인다
export function step(g: Breakout, p: Paddle): void {
  if (g.over) return;
  if (g.hold) {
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
  if (g.vy > 0 && ny >= p.row && g.by < p.row && c >= p.c - 2 && c <= p.c + 1) {
    ny = 2 * p.row - ny;
    g.vy = -Math.abs(g.vy);
    g.vx = clamp(g.vx + (nx - (p.c + 0.5)) * 0.09, -0.45, 0.45);
  } else if (ny > p.row + 1.2 || ny >= ROWS) {
    g.lives--;
    g.hold = true;
    if (!g.lives) g.over = true;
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
    for (let c = p.c - 2; c <= p.c + 1; c++) if (c >= 0 && c < COLS) grid[p.row]![c] = PADDLE_COLOR;
    const bc = Math.floor(g.bx);
    const br = Math.floor(g.by);
    if (bc >= 0 && bc < COLS && br >= 0 && br < ROWS) grid[br]![bc] = BALL;
  }
  return grid.map((row) => row.join("")).join("");
}

// 큐브 윗면(8 × 8): 기다리는 중 = 재생 표시, 하는 중 = 남은 목숨, 끝 = 점수(두 자리)
const PLAY = ["##......", "####....", "######..", "########", "######..", "####....", "##......", "........"];
const DIGIT: Record<string, string> = {
  "0": "###/#.#/#.#/#.#/###",
  "1": ".#./##./.#./.#./###",
  "2": "###/..#/###/#../###",
  "3": "###/..#/###/..#/###",
  "4": "#.#/#.#/###/..#/..#",
  "5": "###/#../###/..#/###",
  "6": "###/#../###/#.#/###",
  "7": "###/..#/.#./.#./.#.",
  "8": "###/#.#/###/#.#/###",
  "9": "###/#.#/###/..#/###",
};

function numberRows(n: number): string[] {
  const s = String(Math.max(0, Math.min(99, n)));
  const x0 = s.length === 1 ? 2 : 0;
  const rows = Array.from({ length: 8 }, () => Array<string>(8).fill("."));
  [...s].forEach((d, k) =>
    DIGIT[d]!.split("/").forEach((line, r) =>
      [...line].forEach((ch, c) => {
        if (ch === "#") rows[r + 1]![x0 + k * 4 + c] = "#";
      }),
    ),
  );
  return rows.map((row) => row.join(""));
}

export function topFace(g: Breakout): { glyph: string | string[]; color: string } {
  if (g.over) return { glyph: numberRows(g.score), color: "#FFD23D" };
  if (g.hold) return { glyph: PLAY, color: "#5BE37D" };
  return { glyph: String(g.lives), color: "#FF6B6B" };
}
