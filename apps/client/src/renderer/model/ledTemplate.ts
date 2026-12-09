import type { LedPic } from "@cubespace/protocol";
import type { FrameAdjust, ImageFrame } from "./imageToPic";

// LED 도안(#53): 8 × 8 칸이 그려진 그림을 내려받아 다른 프로그램에서 GIF로 그린 뒤 올리면, 칸 가운데 색을 그대로 읽는다.
export const TEMPLATE_SIDE = 256;
const CELL = TEMPLATE_SIDE / 8;
const LINE = [64, 64, 64, 255]; // 칸 경계 선. 칸 가운데를 읽으니 선 색은 결과에 들어가지 않는다
const OFF = [0, 0, 0, 255];
// 두 픽셀이 이만큼(RGB 거리) 넘게 다르면 다른 색이다(GIF 압축 · 안티에일리어싱 여유)
const SAME = 24;
const MAX_ZOOM = 300; // 이미지 넣기의 확대 막대 끝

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

const px = (f: ImageFrame, x: number, y: number) => 4 * (Math.floor(y) * f.width + Math.floor(x));
function same(f: ImageFrame, a: number, b: number) {
  const r = f.rgba;
  if (r[a + 3] < 128 || r[b + 3] < 128) return r[a + 3] < 128 === r[b + 3] < 128;
  return (r[a] - r[b]) ** 2 + (r[a + 1] - r[b + 1]) ** 2 + (r[a + 2] - r[b + 2]) ** 2 <= SAME ** 2;
}

// (x0, y0)에서 한 변 side인 범위를 8 × 8로 나눈 칸마다, 가운데 inner 비율 안이 한 색인가
function cellsUniform(f: ImageFrame, x0: number, y0: number, side: number, inner: number) {
  const s = side / 8;
  const half = Math.max(0, (s * inner) / 2);
  for (let cell = 0; cell < 64; cell++) {
    const cx = x0 + ((cell % 8) + 0.5) * s,
      cy = y0 + (Math.floor(cell / 8) + 0.5) * s;
    const c = px(f, cx, cy);
    for (let y = Math.ceil(cy - half); y <= Math.floor(cy + half); y++)
      for (let x = Math.ceil(cx - half); x <= Math.floor(cx + half); x++)
        if (x >= 0 && y >= 0 && x < f.width && y < f.height && !same(f, px(f, x, y), c)) return false;
  }
  return true;
}

// 칸 그림이면 칸 범위가 64 × 64 결과를 꽉 채우는 확대 · 위치를 돌려준다. 아니면 null.
// 1) 한 변이 8의 배수인 정사각 그림이 칸마다(경계 1px을 빼고) 한 색: 도안 · 8 × 8 픽셀 그림 → 그대로
// 2) 배경(왼쪽 위 모서리 색) 안에 칸들이 있고 칸 사이가 배경이며 칸 가운데가 한 색: LED 화면을 그린 그림 → 칸 범위에 맞춤
export function gridFit(f: ImageFrame): Pick<FrameAdjust, "zoom" | "x" | "y"> | null {
  const { width: w, height: h } = f;
  if (w === h && w >= 8 && w % 8 === 0) {
    const s = w / 8;
    if (cellsUniform(f, 0, 0, w, s >= 4 ? (s - 2) / s : 0)) return { zoom: 100, x: 0, y: 0 };
  }
  // 배경과 다른 픽셀의 범위
  const bg = 0;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!same(f, px(f, x, y), bg)) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) return null;
  const bw = x1 - x0 + 1,
    bh = y1 - y0 + 1,
    side = Math.max(bw, bh);
  if (side < 16 || Math.abs(bw - bh) > side * 0.1) return null;
  const s = side / 8;
  // 칸 사이(경계 근처)가 대부분 배경이어야 칸 그림이다
  let gaps = 0,
    total = 0;
  for (let r = 0; r < 8; r++)
    for (let k = 1; k < 8; k++) {
      const along = (r + 0.5) * s,
        across = k * s;
      for (const [x, y] of [
        [x0 + across, y0 + along],
        [x0 + along, y0 + across],
      ]) {
        total++;
        // 틈이 칸 경계보다 조금 앞에 있을 수 있어 경계 앞 반 칸 안에서 배경을 찾는다
        for (let d = 0; d <= s / 2; d++) {
          const gx = x === x0 + across ? x - d : x,
            gy = y === y0 + across ? y - d : y;
          if (same(f, px(f, gx, gy), bg)) {
            gaps++;
            break;
          }
        }
      }
    }
  if (gaps < total * 0.9 || !cellsUniform(f, x0, y0, side, 0.3)) return null;
  const big = Math.max(w, h);
  const zoom = Math.round((100 * big) / side); // 확대 막대가 정수라 맞춰 반올림한다(칸 가운데를 읽으니 1% 차이는 상관없다)
  if (zoom > MAX_ZOOM) return null;
  const s2 = (big * 100) / zoom; // 반올림한 확대로 꽉 차는 한 변
  return { zoom, x: (w / 2 - (x0 + side / 2)) / s2, y: (h / 2 - (y0 + side / 2)) / s2 };
}
