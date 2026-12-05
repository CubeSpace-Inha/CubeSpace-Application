import type { LedPic } from "@cubespace/protocol";
import { blankPic } from "./picEdit";

export type ImageFrame = { rgba: Uint8ClampedArray; width: number; height: number; ms: number };

type Rgb = [number, number, number];
const MAX_FRAMES = 16;
const MAX_COLORS = 15;
// 평균색의 가장 밝은 채널이 이 값(0~255) 이하면 아주 어두운 칸으로 보고 끈다. 큐브는 화면보다 어둡게 내 거의 보이지 않는다
const DARK = 16;

// 칸 영역의 알파 가중 평균. 평균 알파가 0.5 미만이거나 아주 어두우면 꺼짐(null)
function cellColors(f: ImageFrame): (Rgb | null)[] {
  const out: (Rgb | null)[] = [];
  for (let cy = 0; cy < 8; cy++) {
    const y0 = Math.floor((cy * f.height) / 8);
    const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * f.height) / 8));
    for (let cx = 0; cx < 8; cx++) {
      const x0 = Math.floor((cx * f.width) / 8);
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * f.width) / 8));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let y = y0; y < Math.min(y1, f.height); y++)
        for (let x = x0; x < Math.min(x1, f.width); x++) {
          const i = (y * f.width + x) * 4;
          const al = f.rgba[i + 3];
          r += f.rgba[i] * al;
          g += f.rgba[i + 1] * al;
          b += f.rgba[i + 2] * al;
          a += al;
          n++;
        }
      const c: Rgb | null = n === 0 || a / n < 127.5 ? null : [Math.round(r / a), Math.round(g / a), Math.round(b / a)];
      out.push(c && Math.max(...c) > DARK ? c : null);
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
      ms: f.ms > 0 ? Math.min(65535, Math.round(f.ms)) : 100,
      px: cells[i].map((c) => (c ? nearest(c) : 0)),
    })),
  };
}
