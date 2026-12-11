import { DEFAULT_GAME_LEVEL, PAD_H, PAD_W, gameLevelOf, type Xy } from "@cubespace/protocol";
import { COLS, ROWS, levelBars, scoreFace } from "./common";
import type { Face, PadGame } from "./types";

// 피하기: 위에서 떨어지는 불빛을 큐브를 좌우로(위아래로도) 밀어 피한다. 큐브가 덮은 칸에 닿으면 바로 끝이고, 점수는 버틴 초다.
// 규칙만 담은 순수 코드이고, 시간은 padLink가 일정 간격으로 step을 불러 흘린다(한 틱 = 50 ms).

const CUBE_MM = 35.8;
const HALF = CUBE_MM / 2;
const CW = PAD_W / COLS;
const CH = PAD_H / ROWS;
const TICKS_PER_SEC = 20;
const DROP = "4"; // 패드 고정색(주황)
const BAR = "2";
const MAX_SPEED = 0.9; // 한 틱에 한 칸을 크게 넘지 않게

// 난이도(GAME_LEVELS 순서): 불빛이 나오는 빈도(base에서 시간이 갈수록 grow씩 늘어 max까지) · 떨어지는 속도(칸 / 틱, 틱마다 accel씩 빨라진다)
const TUNING = [
  { base: 0.04, grow: 0.0001, max: 0.14, lo: 0.1, hi: 0.17, accel: 0.0001 },
  { base: 0.14, grow: 0.0004, max: 0.5, lo: 0.22, hi: 0.38, accel: 0.0004 },
  { base: 0.2, grow: 0.0006, max: 0.65, lo: 0.3, hi: 0.5, accel: 0.0004 },
] as const;

type Drop = { c: number; y: number; v: number };

export type Dodge = {
  level: number;
  fresh: boolean; // 아직 시작하지 않았다: 최고 기록과 난이도를 보이는 준비 화면
  over: boolean;
  t: number; // 버틴 틱
  score: number; // 버틴 초
  drops: Drop[];
};

export function newGame(level = DEFAULT_GAME_LEVEL): Dodge {
  return { level: gameLevelOf(level), fresh: true, over: false, t: 0, score: 0, drops: [] };
}

// 큐브(35.8 mm)가 덮는 LED 칸. 패드는 큐브 자리를 LED 한 칸 단위로만 읽는다
export function footprint([x, y]: Xy) {
  const rx = (Math.floor(x / CW) + 0.5) * CW;
  const ry = (Math.floor(y / CH) + 0.5) * CH;
  return {
    c0: Math.ceil((rx - HALF) / CW - 0.5),
    c1: Math.floor((rx + HALF) / CW - 0.5),
    r0: Math.ceil((ry - HALF) / CH - 0.5),
    r1: Math.floor((ry + HALF) / CH - 0.5),
  };
}

// 한 번 두드림: 끝났으면 준비 화면(새 판), 준비 중이면 시작
export function tap(g: Dodge): Dodge {
  if (g.over) return newGame(g.level);
  g.fresh = false;
  return g;
}

// 50 ms만큼 흘린다. 큐브가 패드 밖이면(xy가 null) 멈춰 선다. rand는 0 이상 1 미만
export function step(g: Dodge, xy: Xy | null, rand: () => number = Math.random): void {
  if (g.over || g.fresh || !xy) return;
  const k = TUNING[g.level]!;
  g.t++;
  g.score = Math.floor(g.t / TICKS_PER_SEC);
  if (rand() < Math.min(k.max, k.base + g.t * k.grow))
    g.drops.push({ c: Math.floor(rand() * COLS), y: -0.5, v: k.lo + rand() * (k.hi - k.lo) + g.t * k.accel });
  const f = footprint(xy);
  g.drops = g.drops.filter((d) => {
    const from = Math.floor(d.y);
    d.y += Math.min(MAX_SPEED, d.v);
    // 이번 틱에 지나친 줄 모두 맞았는지 본다(빠른 불빛이 큐브를 건너뛰지 않게)
    for (let r = Math.max(from, 0); r <= Math.floor(d.y); r++)
      if (r >= f.r0 && r <= f.r1 && d.c >= f.c0 && d.c <= f.c1) g.over = true;
    return d.y < ROWS;
  });
}

// 패드 그림 한 판(24 × 16, 행 우선). 큐브가 덮은 칸은 안 보이므로 큐브 자리는 그리지 않는다
export function cells(g: Dodge): string {
  const grid = Array.from({ length: ROWS }, () => Array<string>(COLS).fill("."));
  for (const d of g.drops) {
    const r = Math.floor(d.y);
    if (r >= 0 && r < ROWS) grid[r]![d.c] = DROP;
  }
  if (g.fresh) levelBars(grid, g.level, BAR);
  return grid.map((row) => row.join("")).join("");
}

export const topFace = (g: Dodge, best = 0, newBest = false): Face => scoreFace(g, best, newBest);

// 고르기 화면의 배경: 흩어진 불빛
const previewGame = () => {
  const g = newGame();
  g.fresh = false;
  g.drops = [
    [2, 1],
    [6, 4],
    [10, 0],
    [13, 6],
    [17, 2],
    [21, 5],
    [4, 9],
    [8, 12],
    [15, 10],
    [19, 13],
    [22, 9],
    [11, 14],
  ].map(([c, y]) => ({ c: c!, y: y!, v: 0 }));
  return cells(g);
};

export const dodge: PadGame = {
  id: "dodge",
  title: ["DODGE"],
  preview: previewGame(),
  start(level) {
    let g = newGame(level);
    return {
      level: g.level,
      tap(n) {
        g = n === 1 ? tap(g) : newGame(g.level);
      },
      step(xy) {
        step(g, xy);
        step(g, xy);
      },
      cells: () => cells(g),
      face: (best, newBest) => topFace(g, best, newBest),
      score: () => g.score,
      over: () => g.over,
      fresh: () => g.fresh,
    };
  },
};
