import type { LedCommand } from "../../../packages/protocol/src/pad";
import { ICON_ROWS } from "../../../packages/protocol/src/glyphs";
import type { Deg } from "./heading";
import { out } from "./lines";

// 받은 큐브 코드의 3 × 5 숫자(한 줄 3비트). 8 × 8 안에서 가로 가운데·위에서 1칸 아래에 둔다
const DIGITS = [0x7b6f, 0x2c97, 0x73e7, 0x73cf, 0x5bc9, 0x79cf, 0x79ef, 0x7249, 0x7bef, 0x7bcf];

const fromText = (lines: string[]) =>
  lines.map((l) => [...l].reduce((b, ch, x) => (ch === "." ? b : b | (0x80 >> x)), 0));

const ON = ["..####..", ".#....#.", "#..##..#", "#.#..#.#", "#.#..#.#", "#..##..#", ".#....#.", "..####.."];
const OFF = ["#......#", ".#....#.", "..#..#..", "...##...", "...##...", "..#..#..", ".#....#.", "#......#"];

export function glyphRows(g: LedCommand["glyph"]): number[] {
  // 장치는 정확히 8줄(16자)만 받으므로 줄 수를 맞춘다
  if (Array.isArray(g)) return fromText(Array.from({ length: 8 }, (_, i) => g[i] ?? ""));
  if (g === "on") return fromText(ON);
  if (g === "off") return fromText(OFF);
  // 빈 도안: 큐브가 미지정 눈을 그린다
  if (g === "none") return Array<number>(8).fill(0);
  if (g === "?") return fromText(ICON_ROWS.q);
  if (!/^[0-9]$/.test(g)) return fromText(ICON_ROWS.q);
  const rows = Array<number>(8).fill(0);
  const d = Number(g);
  for (let y = 0; y < 5; y++) rows[1 + y] = ((DIGITS[d] >> (12 - y * 3)) & 7) << 3;
  return rows;
}

// 큐브가 시계 방향으로 d만큼 돌면 그림은 반대로 돌려야 윗면 글자가 바로 보인다
export function rotateRows(rows: number[], d: Deg): number[] {
  let cur = rows;
  for (let k = ((360 - d) / 90) % 4; k > 0; k--) {
    cur = cur.map((_, r) => cur.reduce((b, row, y) => b | (((row >> (7 - r)) & 1) << y), 0));
  }
  return cur;
}

export function ledLine(slot: number, cmd: LedCommand, d: Deg): string {
  return out.led(slot, cmd.color.replace("#", ""), cmd.blink, rotateRows(glyphRows(cmd.glyph), d));
}
