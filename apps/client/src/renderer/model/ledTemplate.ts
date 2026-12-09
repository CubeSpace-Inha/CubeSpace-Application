import type { LedPic } from "@cubespace/protocol";
import type { ImageFrame } from "./imageToPic";

// LED 도안(#53): 8 × 8 칸이 그려진 그림을 내려받아 다른 프로그램에서 GIF로 그린 뒤 올리면, 칸 가운데 색을 그대로 읽는다.
export const TEMPLATE_SIDE = 256;
const CELL = TEMPLATE_SIDE / 8;
const LINE = [64, 64, 64, 255]; // 칸 경계 선. 칸 가운데를 읽으니 선 색은 결과에 들어가지 않는다
const OFF = [0, 0, 0, 255];
// 칸 안 픽셀이 칸 가운데 색과 이만큼(RGB 거리) 넘게 다르면 도안이 아니다(사진 · 그라데이션)
const SAME = 24;

const rgbaOf = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)).concat(255);

// 고른 장(frame)의 그림을 칸마다 채운 256 × 256 도안. 칸 왼쪽 · 위 경계에 1px 선을 긋는다
export function templateFrame(pic: LedPic, frame: number): ImageFrame {
  const px = pic.frames[frame]?.px ?? [];
  const colors = pic.palette.map(rgbaOf);
  const rgba = new Uint8ClampedArray(TEMPLATE_SIDE * TEMPLATE_SIDE * 4);
  for (let y = 0; y < TEMPLATE_SIDE; y++)
    for (let x = 0; x < TEMPLATE_SIDE; x++) {
      const v = px[Math.floor(y / CELL) * 8 + Math.floor(x / CELL)] ?? 0;
      const c = x % CELL === 0 || y % CELL === 0 ? LINE : v ? (colors[v - 1] ?? OFF) : OFF;
      rgba.set(c, 4 * (y * TEMPLATE_SIDE + x));
    }
  return { width: TEMPLATE_SIDE, height: TEMPLATE_SIDE, rgba, ms: 0 };
}

const center = (f: ImageFrame, s: number, cell: number) => {
  const x = (cell % 8) * s + Math.floor(s / 2),
    y = Math.floor(cell / 8) * s + Math.floor(s / 2);
  return 4 * (y * f.width + x);
};

// 정사각이고 한 변이 8의 배수이며, 칸마다 (경계 1px을 빼고) 한 색이면 도안 모양이다. 진짜 8 × 8 그림도 맞다
export function isGridFrame(f: ImageFrame): boolean {
  if (f.width !== f.height || f.width < 8 || f.width % 8) return false;
  const s = f.width / 8;
  const rim = s >= 4 ? 1 : 0;
  for (let cell = 0; cell < 64; cell++) {
    const c = center(f, s, cell);
    const x0 = (cell % 8) * s,
      y0 = Math.floor(cell / 8) * s;
    for (let y = y0 + rim; y < y0 + s - rim; y++)
      for (let x = x0 + rim; x < x0 + s - rim; x++) {
        const j = 4 * (y * f.width + x);
        if (f.rgba[j + 3] < 128 !== f.rgba[c + 3] < 128) return false;
        if (f.rgba[j + 3] < 128) continue;
        const d =
          (f.rgba[j] - f.rgba[c]) ** 2 + (f.rgba[j + 1] - f.rgba[c + 1]) ** 2 + (f.rgba[j + 2] - f.rgba[c + 2]) ** 2;
        if (d > SAME ** 2) return false;
      }
  }
  return true;
}

// 도안 모양 그림을 칸 가운데 색으로 채운 64 × 64 장으로(convertFrames가 8 × 8 블록마다 한 색을 읽는다)
export function gridCells(f: ImageFrame): ImageFrame {
  const s = f.width / 8;
  const rgba = new Uint8ClampedArray(64 * 64 * 4);
  for (let cell = 0; cell < 64; cell++) {
    const c = f.rgba.subarray(center(f, s, cell), center(f, s, cell) + 4);
    for (let dy = 0; dy < 8; dy++)
      for (let dx = 0; dx < 8; dx++) rgba.set(c, 4 * ((Math.floor(cell / 8) * 8 + dy) * 64 + (cell % 8) * 8 + dx));
  }
  return { width: 64, height: 64, rgba, ms: f.ms };
}
