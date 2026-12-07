import type { LedPic } from "@cubespace/protocol";
import { blankPic, isBlankPic } from "./picEdit";

export type ImageFrame = { rgba: Uint8ClampedArray; width: number; height: number; ms: number };

type Rgb = [number, number, number];
const MAX_FRAMES = 16;
const MAX_COLORS = 15;
// 픽셀의 가장 밝은 채널이 이 값(0~255) 이하면 꺼진 픽셀로 센다. 큐브는 화면보다 어둡게 내 거의 보이지 않는다
const DARK = 16;

// 칸 안에서 가장 많은 색. 평균을 내면 경계에 걸친 칸마다 원본에 없는 섞인 색이 생겨 15색 자리를 차지한다.
// 픽셀은 알파만큼 센다. 투명 · 아주 어두운 몫이 보이는 몫 전체보다 크면 꺼짐(null).
// 아니면 채널마다 16단계로 묶은 무리 중 가장 큰 무리에서 가장 많은 정확한 색을 쓴다
function cellColors(f: ImageFrame): (Rgb | null)[] {
  const out: (Rgb | null)[] = [];
  for (let cy = 0; cy < 8; cy++) {
    const y0 = Math.floor((cy * f.height) / 8);
    const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * f.height) / 8));
    for (let cx = 0; cx < 8; cx++) {
      const x0 = Math.floor((cx * f.width) / 8);
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * f.width) / 8));
      const groups = new Map<number, Map<number, number>>();
      let off = 0;
      let seen = 0;
      for (let y = y0; y < Math.min(y1, f.height); y++)
        for (let x = x0; x < Math.min(x1, f.width); x++) {
          const i = (y * f.width + x) * 4;
          const c: Rgb = [f.rgba[i], f.rgba[i + 1], f.rgba[i + 2]];
          const w = f.rgba[i + 3] / 255;
          off += 1 - w;
          if (Math.max(...c) <= DARK) {
            off += w;
            continue;
          }
          if (w === 0) continue;
          seen += w;
          const group = ((c[0] >> 4) << 8) | ((c[1] >> 4) << 4) | (c[2] >> 4);
          let exact = groups.get(group);
          if (!exact) groups.set(group, (exact = new Map()));
          exact.set(key(c), (exact.get(key(c)) ?? 0) + w);
        }
      let best: Map<number, number> | null = null;
      let bestN = 0;
      for (const exact of groups.values()) {
        const n = [...exact.values()].reduce((s, v) => s + v, 0);
        if (n > bestN) {
          best = exact;
          bestN = n;
        }
      }
      if (!best || off > seen) {
        out.push(null);
        continue;
      }
      const [k] = [...best].reduce((a, b) => (b[1] > a[1] ? b : a));
      out.push([(k >> 16) & 255, (k >> 8) & 255, k & 255]);
    }
  }
  return out;
}

const key = (c: Rgb) => (c[0] << 16) | (c[1] << 8) | c[2];
const hex = (c: Rgb) => "#" + key(c).toString(16).padStart(6, "0").toUpperCase();
const dist = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

// 중앙값 자르기(median cut): 가장 넓게 퍼진 채널의 가중 중앙에서 나누고, 묶음마다 가중 평균을 대표색으로 쓴다
function reduce(counts: Map<number, number>, max: number): Rgb[] {
  type Item = { c: Rgb; n: number };
  const items: Item[] = [...counts].map(([k, n]) => ({ c: [(k >> 16) & 255, (k >> 8) & 255, k & 255], n }));
  if (items.length <= max) return items.map((i) => i.c);
  const boxes: Item[][] = [items];
  const range = (box: Item[]) => {
    let best = { ch: 0, span: -1 };
    for (let ch = 0; ch < 3; ch++) {
      const v = box.map((i) => i.c[ch]);
      const span = Math.max(...v) - Math.min(...v);
      if (span > best.span) best = { ch, span };
    }
    return best;
  };
  while (boxes.length < max) {
    let pick = -1;
    let pickSpan = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      const { span } = range(b);
      if (span > pickSpan) {
        pick = i;
        pickSpan = span;
      }
    });
    if (pick < 0) break;
    const box = boxes[pick];
    const { ch } = range(box);
    box.sort((a, b) => a.c[ch] - b.c[ch]);
    const total = box.reduce((s, i) => s + i.n, 0);
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < box.length - 1; i++) {
      acc += box[i].n;
      cut = i + 1;
      if (acc >= total / 2) break;
    }
    boxes.splice(pick, 1, box.slice(0, cut), box.slice(cut));
  }
  return boxes.map((box) => {
    const total = box.reduce((s, i) => s + i.n, 0);
    const avg = (ch: number) => Math.round(box.reduce((s, i) => s + i.c[ch] * i.n, 0) / total);
    return [avg(0), avg(1), avg(2)] as Rgb;
  });
}

export function imageToPic(frames: ImageFrame[], loop: boolean): LedPic {
  const src = frames.slice(0, MAX_FRAMES);
  // 장이 없는 결과로 장 0개 그림을 만들면 편집기가 그릴 장이 없다: 빈 한 장으로 둔다
  if (!src.length) return { ...blankPic(), loop };
  const cells = src.map(cellColors);
  const counts = new Map<number, number>();
  for (const f of cells) for (const c of f) if (c) counts.set(key(c), (counts.get(key(c)) ?? 0) + 1);
  const colors = reduce(counts, MAX_COLORS);
  if (colors.length === 0) colors.push([255, 255, 255]);
  const nearest = (c: Rgb) => {
    let best = 0;
    for (let i = 1; i < colors.length; i++) if (dist(c, colors[i]) < dist(c, colors[best])) best = i;
    return best + 1;
  };
  return {
    loop,
    palette: colors.map(hex),
    frames: src.map((f, i) => ({
      ms: frameMs(f.ms, 100),
      px: cells[i].map((c) => (c ? nearest(c) : 0)),
    })),
  };
}

export type ImageInsert = { pic: LedPic; first: number; added: number; cut: number };

const frameMs = (ms: number, fallback: number) => (ms > 0 ? Math.min(65535, Math.round(ms)) : fallback);

// 빈 그림은 넣은 장으로 바꾸고, 아니면 after 장 뒤에 끼운다. 지금 팔레트는 앞에 그대로 두고 새 색만 뒤에 붙인다
export function insertImages(p: LedPic, after: number, frames: ImageFrame[]): ImageInsert {
  const blank = isBlankPic(p);
  const room = blank ? MAX_FRAMES : MAX_FRAMES - p.frames.length;
  const src = frames.slice(0, Math.max(0, room));
  const cut = frames.length - src.length;
  if (blank) return { pic: imageToPic(src, p.loop), first: 0, added: src.length, cut };
  if (!src.length) return { pic: p, first: after + 1, added: 0, cut };

  const cells = src.map(cellColors);
  const counts = new Map<number, number>();
  for (const f of cells) for (const c of f) if (c) counts.set(key(c), (counts.get(key(c)) ?? 0) + 1);
  // 남은 자리가 0이면 reduce가 한 색을 돌려줘 16색이 되므로 부르지 않는다
  const free = MAX_COLORS - p.palette.length;
  // 이미 팔레트에 있는 색은 새 항목으로 더하지 않는다(그 칸은 아래 nearest가 그 항목에 잇는다)
  for (const h of p.palette) counts.delete(parseInt(h.slice(1), 16));
  const palette = free > 0 && counts.size ? [...p.palette, ...reduce(counts, free).map(hex)] : p.palette;
  const rgb = palette.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb);
  const nearest = (c: Rgb) => {
    let best = 0;
    for (let i = 1; i < rgb.length; i++) if (dist(c, rgb[i]) < dist(c, rgb[best])) best = i;
    return best + 1;
  };
  const added = src.map((f, i) => ({
    ms: frameMs(f.ms, p.frames[after].ms),
    px: cells[i].map((c) => (c ? nearest(c) : 0)),
  }));
  const at = after + 1;
  return {
    pic: { ...p, palette, frames: [...p.frames.slice(0, at), ...added, ...p.frames.slice(at)] },
    first: at,
    added: added.length,
    cut,
  };
}

export const sortImageFiles = <T extends { name: string; type: string }>(files: readonly T[]): T[] =>
  files
    .filter((f) => f.type.startsWith("image/"))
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
