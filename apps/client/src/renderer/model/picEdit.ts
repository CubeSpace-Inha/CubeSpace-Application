import type { LedPic } from "@cubespace/protocol";

const MAX_FRAMES = 16;
const MAX_COLORS = 15;
const blankPx = () => new Array<number>(64).fill(0);

export const blankPic = (): LedPic => ({
  loop: true,
  palette: ["#FFFFFF"],
  frames: [{ ms: 100, px: blankPx() }],
});

const upper = (hex: string) => hex.toUpperCase();

export const NEXT_COLORS = [
  "#FF3B30",
  "#FF9500",
  "#FFCC00",
  "#34C759",
  "#00C7BE",
  "#007AFF",
  "#AF52DE",
  "#FF2D55",
  "#5AC8FA",
  "#5856D6",
  "#A2845E",
  "#FFFFFF",
  "#8E8E93",
  "#30B0C7",
  "#FFD60A",
];

// "색 추가"가 넣을 색: 목록에서 팔레트에 아직 없는 첫 색(대소문자 무시). 모두 있으면 첫 색
export function nextColor(palette: readonly string[]): string {
  const have = new Set(palette.map(upper));
  return NEXT_COLORS.find((c) => !have.has(c)) ?? NEXT_COLORS[0];
}

export function paint(p: LedPic, frame: number, cell: number, color: number): LedPic {
  if (!p.frames[frame] || p.frames[frame].px[cell] === color) return p;
  return {
    ...p,
    frames: p.frames.map((f, i) => (i === frame ? { ...f, px: f.px.map((v, c) => (c === cell ? color : v)) } : f)),
  };
}

export function addFrame(p: LedPic): LedPic {
  if (p.frames.length >= MAX_FRAMES) return p;
  return { ...p, frames: [...p.frames, { ms: 100, px: blankPx() }] };
}

export function dupFrame(p: LedPic, frame: number): LedPic {
  const src = p.frames[frame];
  if (!src || p.frames.length >= MAX_FRAMES) return p;
  const frames = [...p.frames];
  frames.splice(frame + 1, 0, { ms: src.ms, px: [...src.px] });
  return { ...p, frames };
}

export function removeFrame(p: LedPic, frame: number): LedPic {
  if (p.frames.length <= 1 || !p.frames[frame]) return p;
  return { ...p, frames: p.frames.filter((_, i) => i !== frame) };
}

export function moveFrame(p: LedPic, from: number, to: number): LedPic {
  const n = p.frames.length;
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return p;
  const frames = [...p.frames];
  frames.splice(to, 0, ...frames.splice(from, 1));
  return { ...p, frames };
}

export const isBlankPic = (p: LedPic): boolean => p.frames.every((f) => f.px.every((v) => v === 0));

// 반복 그림의 첫 장은 마지막 장이 앞 장이다. 1장이면 자기 자신뿐이라 없다
export function prevFrameIndex(p: LedPic, frame: number): number {
  if (frame > 0) return frame - 1;
  return p.loop && p.frames.length > 1 ? p.frames.length - 1 : -1;
}

export function msText(ms: number): string {
  const digits = ms % 100 === 0 ? 1 : ms % 10 === 0 ? 2 : 3;
  return `${(ms / 1000).toFixed(digits)}초`;
}

export function setFrameMs(p: LedPic, frame: number, ms: number): LedPic {
  if (!p.frames[frame]) return p;
  const v = Math.min(65535, Math.max(1, Math.round(Number.isFinite(ms) ? ms : 1)));
  return { ...p, frames: p.frames.map((f, i) => (i === frame ? { ...f, ms: v } : f)) };
}

export function addColor(p: LedPic, hex: string): LedPic {
  if (p.palette.length >= MAX_COLORS) return p;
  return { ...p, palette: [...p.palette, upper(hex)] };
}

export function setColor(p: LedPic, index: number, hex: string): LedPic {
  if (index < 0 || index >= p.palette.length) return p;
  return { ...p, palette: p.palette.map((c, i) => (i === index ? upper(hex) : c)) };
}

// 칸 번호는 1부터라, 지운 색 뒤의 번호를 하나씩 당긴다
export function removeColor(p: LedPic, index: number): LedPic {
  if (p.palette.length <= 1 || index < 0 || index >= p.palette.length) return p;
  const gone = index + 1;
  return {
    ...p,
    palette: p.palette.filter((_, i) => i !== index),
    frames: p.frames.map((f) => ({ ...f, px: f.px.map((v) => (v === gone ? 0 : v > gone ? v - 1 : v)) })),
  };
}

export const mirrorOf = (cell: number) => Math.floor(cell / 8) * 8 + 7 - (cell % 8);
export function paintCells(p: LedPic, frame: number, cells: number[], color: number) {
  const src = p.frames[frame];
  if (!src || !cells.some((c) => src.px[c] !== color)) return p;
  const px = [...src.px];
  for (const i of cells) px[i] = color;
  return { ...p, frames: p.frames.map((f, i) => (i === frame ? { ...f, px } : f)) };
}
export function fill(p: LedPic, frame: number, cell: number, color: number) {
  const px = p.frames[frame]?.px;
  if (!px || px[cell] === undefined || px[cell] === color) return p;
  const region = new Set([cell]);
  for (const i of region) {
    const neighbors = [i - 8, i + 8];
    if (i % 8) neighbors.push(i - 1);
    if (i % 8 < 7) neighbors.push(i + 1);
    for (const j of neighbors) if (px[j] === px[cell]) region.add(j);
  }
  return paintCells(p, frame, [...region], color);
}
export function usedColors(p: LedPic) {
  const used = new Set(p.frames.flatMap((f) => f.px));
  return p.palette.map((_, i) => i + 1).filter((n) => used.has(n));
}
export function compactPic(p: LedPic): LedPic {
  const used = usedColors(p);
  if (!used.length) used.push(1);
  if (used.length === p.palette.length) return p;
  return {
    ...p,
    palette: used.map((i) => p.palette[i - 1]),
    frames: p.frames.map((f) => ({ ...f, px: f.px.map((v) => used.indexOf(v) + 1) })),
  };
}
export function addPaletteColor(p: LedPic, hex: string) {
  const found = p.palette.findIndex((c) => upper(c) === upper(hex));
  if (found >= 0) return { pic: p, index: found + 1 };
  const base = p.palette.length >= MAX_COLORS ? compactPic(p) : p;
  if (base.palette.length >= MAX_COLORS) return { pic: p, index: -1 };
  return { pic: addColor(base, hex), index: base.palette.length + 1 };
}
export function pushRecent(recent: readonly string[], hex: string) {
  return [...new Set([hex, ...recent].map(upper))].slice(0, 10);
}
export function recentColors(p: LedPic, recent: readonly string[]) {
  const used = usedColors(p),
    palette = p.palette.map(upper);
  const unused = palette.map((hex, i) => ({ hex, index: i + 1 })).filter((item) => !used.includes(item.index));
  const ordered = [...new Set(recent.map(upper))];
  const rank = (hex: string) => {
    const i = ordered.indexOf(hex);
    return i < 0 ? ordered.length : i;
  };
  return [
    ...unused.sort((a, b) => rank(a.hex) - rank(b.hex)),
    ...ordered.filter((c) => !palette.includes(c)).map((hex) => ({ hex, index: 0 })),
  ].slice(0, 10);
}
