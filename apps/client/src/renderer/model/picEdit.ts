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

const NEXT_COLORS = [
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
