import type { Face } from "./types";

// 게임들이 함께 쓰는 것: 패드 칸 수 · 큐브 윗면 숫자 · 시작 화면의 난이도 표시 · 고르기 화면의 타이틀 글자

export const COLS = 24;
export const ROWS = 16;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// 3 × 5 숫자 글꼴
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

// 큐브 윗면(8 × 8)에 두 자리까지 숫자를 쓴다. 99를 넘으면 99
export function numberRows(n: number): string[] {
  const s = String(clamp(Math.floor(n), 0, 99));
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

// 큐브 윗면 공통: 시작 화면 = 최고 기록(노랑), 하는 중 = 지금 점수(흰색), 끝 = 점수(노랑, 기록을 넘으면 깜빡임)
export function scoreFace(s: { over: boolean; fresh: boolean; score: number }, best: number, newBest: boolean): Face {
  if (s.over) return { glyph: numberRows(s.score), color: "#FFD23D", blink: newBest };
  if (s.fresh) return { glyph: numberRows(best), color: "#FFD23D", blink: false };
  return { glyph: numberRows(s.score), color: "#FFFFFF", blink: false };
}

// 패드 가장자리(아크릴 · LED 판 둘레)가 하얗게 보여서, 게임 화면은 맨 바깥 한 줄(위 · 아래 · 양옆)을 끄고 보낸다
export function trimEdge(cells: string): string {
  const out = [...cells];
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) if (y === 0 || y === ROWS - 1 || x === 0 || x === COLS - 1) out[y * COLS + x] = ".";
  return out.join("");
}

// 시작 화면: 패드 둘째 줄(맨 바깥 줄은 꺼서)에 난이도를 칸 묶음(쉬움 1 · 보통 2 · 어려움 3개)으로 보인다
export function levelBars(grid: string[][], level: number, color: string) {
  for (let k = 0; k <= level; k++) for (let c = 0; c < 4; c++) grid[1]![k * 5 + 1 + c] = color;
}

// 3 × 5 영문 대문자 글꼴(고르기 화면의 타이틀)
const LETTER: Record<string, string> = {
  A: ".#./#.#/###/#.#/#.#",
  B: "##./#.#/##./#.#/##.",
  C: ".##/#../#../#../.##",
  D: "##./#.#/#.#/#.#/##.",
  E: "###/#../##./#../###",
  F: "###/#../##./#../#..",
  G: ".##/#../#.#/#.#/.##",
  H: "#.#/#.#/###/#.#/#.#",
  I: "###/.#./.#./.#./###",
  J: "..#/..#/..#/#.#/.#.",
  K: "#.#/#.#/##./#.#/#.#",
  L: "#../#../#../#../###",
  M: "#.#/###/###/#.#/#.#",
  N: "##./#.#/#.#/#.#/#.#",
  O: ".#./#.#/#.#/#.#/.#.",
  P: "##./#.#/##./#../#..",
  Q: ".#./#.#/#.#/##./.##",
  R: "##./#.#/##./#.#/#.#",
  S: ".##/#../.#./..#/##.",
  T: "###/.#./.#./.#./.#.",
  U: "#.#/#.#/#.#/#.#/###",
  V: "#.#/#.#/#.#/#.#/.#.",
  W: "#.#/#.#/###/###/#.#",
  X: "#.#/#.#/.#./#.#/#.#",
  Y: "#.#/#.#/.#./.#./.#.",
  Z: "###/..#/.#./#../###",
  " ": ".../.../.../.../...",
};
// ◀(왼쪽 끝) · ▶(오른쪽 끝은 같은 모양을 뒤집어 그린다). 하늘색 고정색
const ARROW_LEFT = [".#", "##", ".#"];
const ARROW_ON = "2"; // 넘어갈 수 있는 쪽: 하늘색(진하게)
const ARROW_OFF = "1"; // 더는 못 가는 쪽: 어두운 보라
const GLYPH_W = 3;
const GLYPH_H = 5;
const LINE_GAP = 3; // 줄 사이 빈 줄(위아래 줄의 검은 테두리가 겹치지 않게)

// 고르기 화면 한 장: 배경(게임 그림) 위에 타이틀을 흰색으로 얹고, 글자 둘레 한 칸(비스듬한 칸까지)은 꺼서 검은 테두리를 딴다.
// lines = 줄마다 영문 대문자(줄 하나는 최대 5글자, 24칸 안에 든다). 글자는 가운데 맞춤.
// nav = 타이틀 양옆에 ◀ ▶를 그린다: 큐브를 돌려 다른 게임으로 넘길 수 있다는 표시(게임이 둘 이상일 때).
// 게임 순서에 끝이 있어서, 넘어갈 수 있는 쪽(prev · next)만 하늘색으로 진하게 그리고 못 가는 쪽은 어두운 보라로 그린다
export type TitleNav = { prev: boolean; next: boolean };
export function titleCells(background: string, lines: readonly string[], nav?: TitleNav): string {
  const grid = Array.from({ length: ROWS }, (_, r) => [...background.slice(r * COLS, (r + 1) * COLS)]);
  const ink = Array.from({ length: ROWS }, () => Array<boolean>(COLS).fill(false));
  const height = lines.length * GLYPH_H + (lines.length - 1) * LINE_GAP;
  const top = Math.max(0, Math.floor((ROWS - height) / 2));
  lines.forEach((text, i) => {
    const chars = [...text.toUpperCase()];
    const width = chars.length * (GLYPH_W + 1) - 1;
    const left = Math.max(0, Math.floor((COLS - width) / 2));
    chars.forEach((ch, k) =>
      (LETTER[ch] ?? LETTER[" "]!).split("/").forEach((row, r) =>
        [...row].forEach((on, c) => {
          if (on !== "#") return;
          const y = top + i * (GLYPH_H + LINE_GAP) + r;
          const x = left + k * (GLYPH_W + 1) + c;
          if (y >= 0 && y < ROWS && x >= 0 && x < COLS) ink[y]![x] = true;
        }),
      ),
    );
  });
  // 테두리(검정 = 꺼짐)를 먼저 따고 그 위에 글자를 얹는다
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++)
      if (ink[y]![x])
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy;
            const xx = x + dx;
            if (yy >= 0 && yy < ROWS && xx >= 0 && xx < COLS) grid[yy]![xx] = ".";
          }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (ink[y]![x]) grid[y]![x] = "w";
  if (nav) {
    // 2 × 3칸 화살표를 세로 가운데(6 ~ 8줄)의 양 끝 두 열에. 글자 위에 덮지만 색이 달라 구분된다
    const mid = Math.floor((ROWS - 3) / 2);
    ARROW_LEFT.forEach((row, r) =>
      [...row].forEach((on, c) => {
        if (on === "#") {
          grid[mid + r]![c + 1] = nav.prev ? ARROW_ON : ARROW_OFF; // ◀
          grid[mid + r]![COLS - 2 - c] = nav.next ? ARROW_ON : ARROW_OFF; // ▶: 같은 모양을 좌우로 뒤집어 오른쪽 끝에
        }
      }),
    );
  }
  return grid.map((row) => row.join("")).join("");
}
