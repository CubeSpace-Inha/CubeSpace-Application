import {
  colorDistance as dist,
  reducePalette as reduce,
  rgbHex as hex,
  rgbKey as key,
  type Rgb,
  type LedPic,
} from "@cubespace/protocol";
import { blankPic, isBlankPic } from "./picEdit";

export type ImageFrame = { rgba: Uint8ClampedArray; width: number; height: number; ms: number };

const MAX_FRAMES = 16;
const MAX_COLORS = 15;
// 픽셀의 가장 밝은 채널이 이 값(0~255) 이하면 꺼진 픽셀로 센다. 큐브는 화면보다 어둡게 내 거의 보이지 않는다
const DARK = 16;

export type ImageInsert = { pic: LedPic; first: number; added: number; cut: number };

const frameMs = (ms: number, fallback: number) => (ms > 0 ? Math.min(65535, Math.round(ms)) : fallback);

// 넣을 수 있는 파일: 이 형식들만, 파일 하나가 10 MB 이하. 움직이는 그림(GIF · WebP · APNG)은 앞 16장까지
export const IMAGE_TYPES = ["image/png", "image/gif", "image/jpeg", "image/webp"] as const;
export const IMAGE_ACCEPT = IMAGE_TYPES.join(",");
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const IMAGE_FORMATS = "PNG · GIF · JPG · WebP";
export const IMAGE_LIMITS = "10 MB 이하 · 움직이는 그림 16장까지";
export const IMAGE_LIMIT_NOTE = `넣을 수 없는 파일이에요. ${IMAGE_FORMATS}, 10 MB 이하만 넣어요.`;
export const sortImageFiles = <T extends { name: string; type: string; size?: number }>(files: readonly T[]): T[] =>
  files
    .filter((f) => (IMAGE_TYPES as readonly string[]).includes(f.type) && (f.size ?? 0) <= MAX_IMAGE_BYTES)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

export function importNote(r: ImageInsert, failed: number): string {
  if (r.added === 0) return "장은 16장까지라 더 넣지 못했어요.";
  const at = r.added === 1 ? `${r.first + 1}장` : `${r.first + 1}~${r.first + r.added}장`;
  let note = `이미지 ${r.added}장을 ${at}에 넣었어요.`;
  if (r.cut) note += ` 16장까지라 ${r.cut}장은 뺐어요.`;
  if (failed) note += ` ${failed}장은 읽지 못했어요.`;
  return note;
}

export type FrameAdjust = { zoom: number; x: number; y: number; bright: number; contrast: number; sat: number };
export const BASE_ADJUST: FrameAdjust = { zoom: 100, x: 0, y: 0, bright: 0, contrast: 0, sat: 0 };

export function removeBackground(f: ImageFrame, tol = 60): ImageFrame {
  const { width, height, rgba } = f;
  const size = width * height;
  const out = rgba.slice();
  for (const corner of [0, width - 1, size - width, size - 1]) {
    const visited = new Uint8Array(size);
    const queue = [corner];
    visited[corner] = 1;
    let seed: number | undefined;
    const enqueue = (i: number) => {
      if (!visited[i]) {
        visited[i] = 1;
        queue.push(i);
      }
    };
    for (let head = 0; head < queue.length; head++) {
      const pos = queue[head],
        j = 4 * pos;
      if (rgba[j + 3] >= 128) {
        seed ??= j;
        if (
          (rgba[j] - rgba[seed]) ** 2 + (rgba[j + 1] - rgba[seed + 1]) ** 2 + (rgba[j + 2] - rgba[seed + 2]) ** 2 >
          tol ** 2
        )
          continue;
      }
      out[j + 3] = 0;
      if (pos % width > 0) enqueue(pos - 1);
      if (pos % width < width - 1) enqueue(pos + 1);
      if (pos >= width) enqueue(pos - width);
      if (pos + width < size) enqueue(pos + width);
    }
  }
  return out.some((v, i) => i % 4 === 3 && v >= 128) ? { ...f, rgba: out } : f;
}

export function fitFrame(f: ImageFrame, a: Pick<FrameAdjust, "zoom" | "x" | "y">): ImageFrame {
  const rgba = new Uint8ClampedArray(64 * 64 * 4);
  const scale = ((64 / Math.max(f.width, f.height)) * a.zoom) / 100;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const sx = Math.floor((x + 0.5 - 32 - a.x * 64) / scale + f.width / 2);
      const sy = Math.floor((y + 0.5 - 32 - a.y * 64) / scale + f.height / 2);
      if (sx < 0 || sx >= f.width || sy < 0 || sy >= f.height) continue;
      const i = 4 * (sy * f.width + sx);
      rgba.set(f.rgba.subarray(i, i + 4), 4 * (64 * y + x));
    }
  return { width: 64, height: 64, rgba, ms: f.ms };
}

export function adjustFrame(f: ImageFrame, a: Pick<FrameAdjust, "bright" | "contrast" | "sat">): ImageFrame {
  if (!a.bright && !a.contrast && !a.sat) return f;
  const rgba = f.rgba.slice();
  const clamp = (n: number) => Math.min(255, Math.max(0, n));
  for (let i = 0; i < rgba.length; i += 4) {
    const channels = [0, 1, 2].map((offset) =>
      clamp((clamp(rgba[i + offset] * (1 + a.bright / 50)) - 128) * (1 + a.contrast / 50) + 128),
    );
    const gray = 0.299 * channels[0] + 0.587 * channels[1] + 0.114 * channels[2];
    channels.forEach((c, k) => {
      rgba[i + k] = gray + (c - gray) * (1 + a.sat / 50);
    });
  }
  return { ...f, rgba };
}

export type ImportPrefs = { count: number | null; removeBg: boolean; keepColors: boolean; all: FrameAdjust };
export const DEFAULT_PREFS: ImportPrefs = { count: null, removeBg: true, keepColors: false, all: BASE_ADJUST };
export type Converted = { palette: string[]; px: number[][]; added: number; auto: number };
export const maxNewColors = (p: LedPic) => (isBlankPic(p) ? MAX_COLORS : MAX_COLORS - p.palette.length);
// 정답 아이콘의 색을 지키면서 그라데이션의 이웃 색을 합치는 거리다.
const MERGE = 48;
const backgrounds = new WeakMap<ImageFrame, ImageFrame>();
function backgroundOf(f: ImageFrame) {
  let out = backgrounds.get(f);
  if (!out) {
    out = removeBackground(f);
    backgrounds.set(f, out);
  }
  return out;
}
function automaticColors(counts: Map<number, number>, limit: number) {
  const groups = reduce(counts, limit);
  const rare = groups.reduce((sum, g) => sum + g.n, 0) * 0.01;
  while (groups.length > 1) {
    let a = -1,
      b = -1,
      best = Infinity;
    for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++) {
        const distance = dist(groups[i].c, groups[j].c);
        if (distance < best && (distance < MERGE ** 2 || Math.min(groups[i].n, groups[j].n) < rare)) {
          a = i;
          b = j;
          best = distance;
        }
      }
    if (a < 0) break;
    const left = groups[a],
      right = groups[b],
      n = left.n + right.n;
    groups[a] = { n, c: left.c.map((v, k) => Math.round((v * left.n + right.c[k] * right.n) / n)) as Rgb };
    groups.splice(b, 1);
  }
  return groups;
}
function cellVotes(f: ImageFrame, colors: Rgb[]) {
  const nearest = new Map<number, number>();
  return Array.from({ length: 64 }, (_, cell) => {
    const votes = Array<number>(colors.length + 1).fill(0);
    let visible = 0;
    for (let dy = 0; dy < 8; dy++)
      for (let dx = 0; dx < 8; dx++) {
        const j = 4 * ((Math.floor(cell / 8) * 8 + dy) * 64 + (cell % 8) * 8 + dx);
        const color: Rgb = [f.rgba[j], f.rgba[j + 1], f.rgba[j + 2]];
        if (Math.max(...color) <= DARK || !f.rgba[j + 3]) continue;
        const k = key(color);
        let index = nearest.get(k);
        if (index === undefined) {
          index = 0;
          for (let i = 1; i < colors.length; i++) if (dist(color, colors[i]) < dist(color, colors[index])) index = i;
          nearest.set(k, index);
        }
        visible += f.rgba[j + 3];
        votes[index + 1] += f.rgba[j + 3];
      }
    return visible * 2 < 64 * 255 ? 0 : votes.indexOf(Math.max(...votes));
  });
}
// 칸 맞춤에서 가장 밝은 채널이 이 값 이하면 꺼짐: LED 화면 그림의 배경 · 꺼진 칸 회색
const GRID_OFF = 72;
// 칸 맞춤: 맞춘 64 × 64 장의 칸(8 × 8 블록)마다 가운데 픽셀 색으로 블록을 채운다. 어두운 색은 꺼짐(투명)
function centerCells(f: ImageFrame): ImageFrame {
  const rgba = new Uint8ClampedArray(64 * 64 * 4);
  for (let cell = 0; cell < 64; cell++) {
    const r = Math.floor(cell / 8),
      c = cell % 8,
      j = 4 * ((r * 8 + 4) * 64 + c * 8 + 4);
    const on = f.rgba[j + 3] >= 128 && Math.max(f.rgba[j], f.rgba[j + 1], f.rgba[j + 2]) > GRID_OFF;
    if (!on) continue;
    for (let dy = 0; dy < 8; dy++)
      for (let dx = 0; dx < 8; dx++) rgba.set(f.rgba.subarray(j, j + 4), 4 * ((r * 8 + dy) * 64 + c * 8 + dx));
  }
  return { width: 64, height: 64, rgba, ms: f.ms };
}
export function convertFrames(
  src: ImageFrame[],
  prefs: ImportPrefs,
  own: Record<number, Partial<FrameAdjust>>,
  base: LedPic,
  grid = false, // 칸 맞춤: 확대 · 위치로 맞춘 칸마다 가운데 색을 읽는다(배경 지우기는 건너뛴다, ledTemplate.gridFit)
): Converted {
  const blank = isBlankPic(base);
  const old = blank ? [] : base.palette;
  const oldRgb = old.map((h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)) as Rgb);
  const frames = src.slice(0, blank ? MAX_FRAMES : MAX_FRAMES - base.frames.length).map((f, i) => {
    const a = { ...prefs.all, ...own[i] };
    if (grid) return centerCells(adjustFrame(fitFrame(f, a), a));
    return adjustFrame(fitFrame(prefs.removeBg ? backgroundOf(f) : f, a), a);
  });
  const counts = new Map<number, number>();
  const max = maxNewColors(base);
  if (max && !(prefs.keepColors && !blank))
    for (const { rgba } of frames)
      for (let j = 0; j < rgba.length; j += 4) {
        if (rgba[j + 3] < 128 || Math.max(rgba[j], rgba[j + 1], rgba[j + 2]) <= DARK) continue;
        const rgb: Rgb = [rgba[j], rgba[j + 1], rgba[j + 2]];
        const k = key(rgb);
        if (old.includes(hex(rgb))) continue;
        counts.set(k, (counts.get(k) ?? 0) + rgba[j + 3] / 255);
      }
  const groups = prefs.count === null ? automaticColors(counts, max) : reduce(counts, Math.min(max, prefs.count));
  const fresh = groups.map((g) => g.c).filter((c) => oldRgb.every((v) => dist(c, v) >= MERGE ** 2));
  if (!fresh.length && blank) fresh.push([255, 255, 255]);
  const colors = [...oldRgb, ...fresh];
  return {
    palette: [...old, ...fresh.map(hex)],
    px: frames.map((f) => cellVotes(f, colors)),
    added: fresh.length,
    auto: fresh.length,
  };
}
export function insertConverted(p: LedPic, after: number, c: Converted, ms: number[], cut: number): ImageInsert {
  const blank = isBlankPic(p),
    first = blank ? 0 : after + 1;
  const frames = c.px.map((px, i) => ({ px, ms: frameMs(ms[i], blank ? 100 : p.frames[after].ms) }));
  if (!frames.length) return { pic: blank ? { ...blankPic(), loop: p.loop } : p, first, cut, added: 0 };
  return {
    pic: {
      loop: p.loop,
      palette: c.palette,
      frames: blank ? frames : [...p.frames.slice(0, first), ...frames, ...p.frames.slice(first)],
    },
    first,
    cut,
    added: frames.length,
  };
}
