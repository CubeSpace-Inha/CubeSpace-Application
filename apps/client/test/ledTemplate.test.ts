import { describe, expect, it } from "vitest";
import type { LedPic } from "@cubespace/protocol";
import { convertFrames, DEFAULT_PREFS, fitFrame, type ImageFrame } from "../src/renderer/model/imageToPic";
import { blankPic } from "../src/renderer/model/picEdit";
import { gridFit, TEMPLATE_SIDE, templateFrame } from "../src/renderer/model/ledTemplate";

const at = (f: ImageFrame, x: number, y: number) =>
  Array.from(f.rgba.subarray(4 * (y * f.width + x), 4 * (y * f.width + x) + 4));

const RED = [255, 0, 0, 255],
  BLUE = [68, 136, 254, 255],
  WHITE = [255, 255, 255, 255],
  OFF = [0, 0, 0, 255];

// LED 화면을 그린 그림: margin 여백, tile 칸, gap 틈. 배경 bg, 꺼진 칸 off, 켠 칸은 color(cell)
function tiles(o: {
  margin: number;
  tile: number;
  gap: number;
  bg: number[];
  off: number[];
  color: (cell: number) => number[] | null;
}): ImageFrame {
  const side = 2 * o.margin + 8 * o.tile + 7 * o.gap;
  const rgba = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      let c = o.bg;
      const gx = x - o.margin,
        gy = y - o.margin,
        p = o.tile + o.gap;
      if (gx >= 0 && gy >= 0 && gx % p < o.tile && gy % p < o.tile && gx < 8 * p && gy < 8 * p)
        c = o.color(Math.floor(gy / p) * 8 + Math.floor(gx / p)) ?? o.off;
      rgba.set(c, 4 * (y * side + x));
    }
  return { width: side, height: side, rgba, ms: 100 };
}
// 받은 GIF(260 × 260, 여백 13 · 칸 24 · 틈 6, 배경 20 · 꺼진 칸 43)와 같은 모양. 눈 두 개
const EYES = new Map([
  [33, WHITE],
  [34, BLUE],
  [41, BLUE],
  [42, BLUE],
  [37, WHITE],
  [38, BLUE],
  [45, BLUE],
  [46, BLUE],
]);
const screenGif = () =>
  tiles({
    margin: 13,
    tile: 24,
    gap: 6,
    bg: [20, 20, 20, 255],
    off: [43, 43, 43, 255],
    color: (c) => EYES.get(c) ?? null,
  });

const convert = (f: ImageFrame, fit = gridFit(f)) =>
  convertFrames([f], { ...DEFAULT_PREFS, all: { ...DEFAULT_PREFS.all, ...fit } }, {}, blankPic(), true);
const lit = (px: number[]) => px.flatMap((v, i) => (v ? [i] : []));

describe("도안 내보내기", () => {
  it("빈 그림이면 칸 선만 있는 256 × 256 도안이다", () => {
    const f = templateFrame(blankPic(), 0);
    expect([f.width, f.height]).toEqual([TEMPLATE_SIDE, TEMPLATE_SIDE]);
    expect(at(f, 16, 16)).toEqual(OFF);
    expect(at(f, 32, 16).slice(0, 3)).not.toEqual([0, 0, 0]); // 칸 경계 선
  });

  it("고른 장의 그림을 칸마다 채우고, 내보낸 도안은 같은 그림으로 읽힌다", () => {
    const pic: LedPic = {
      loop: true,
      palette: ["#FF0000", "#0000FF"],
      frames: [
        { ms: 100, px: Array<number>(64).fill(0) },
        { ms: 100, px: Array.from({ length: 64 }, (_, i) => (i === 0 ? 1 : i === 63 ? 2 : 0)) },
      ],
    };
    const f = templateFrame(pic, 1);
    expect(at(f, 16, 16)).toEqual(RED);
    expect(at(f, 240, 240)).toEqual([0, 0, 255, 255]);
    expect(gridFit(f)).toEqual({ zoom: 100, x: 0, y: 0 });
    const c = convert(f);
    expect(c.palette).toEqual(["#FF0000", "#0000FF"]);
    expect(lit(c.px[0]!)).toEqual([0, 63]);
  });
});

describe("칸 그림 알아보기", () => {
  it("여백 · 틈이 있는 LED 화면 그림은 칸 범위에 맞춰 확대 · 위치를 잡는다", () => {
    const fit = gridFit(screenGif());
    expect(fit).not.toBeNull();
    expect(fit!.zoom).toBe(111); // 정수(확대 막대 · 표시)
    expect(Math.abs(fit!.x)).toBeLessThan(0.01);
  });

  it("칸 가운데 색만 읽고 꺼진 칸 회색 · 배경은 꺼짐으로 본다", () => {
    const c = convert(screenGif());
    expect(lit(c.px[0]!)).toEqual([...EYES.keys()].sort((a, b) => a - b));
    expect(c.palette).toHaveLength(2);
    expect(c.palette).toContain("#FFFFFF");
    expect(c.palette).toContain("#4488FE");
  });

  it("여백이 한쪽으로 치우쳐도 칸 범위를 찾는다", () => {
    const f = screenGif();
    // 오른쪽 · 아래에 배경 40px를 더 붙인다
    const side = f.width + 40,
      rgba = new Uint8ClampedArray(side * side * 4);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++)
        rgba.set(x < f.width && y < f.height ? at(f, x, y) : [20, 20, 20, 255], 4 * (y * side + x));
    const c = convert({ width: side, height: side, rgba, ms: 100 });
    expect(lit(c.px[0]!)).toEqual([...EYES.keys()].sort((a, b) => a - b));
  });

  it("진짜 8 × 8 · 64 × 64 픽셀 그림도 칸 그림이다", () => {
    for (const s of [1, 8]) {
      const f = tiles({ margin: 0, tile: s, gap: 0, bg: OFF, off: OFF, color: (c) => (c === 9 ? RED : null) });
      expect(gridFit(f)).toEqual({ zoom: 100, x: 0, y: 0 });
      expect(lit(convert(f).px[0]!)).toEqual([9]);
    }
  });

  it("사진처럼 칸 안 색이 섞인 그림은 칸 그림이 아니다", () => {
    const f = screenGif();
    for (let x = 0; x < f.width; x++) f.rgba.set([x % 256, 100, 50, 255], 4 * (130 * f.width + x));
    expect(gridFit(f)).toBeNull();
    const odd: ImageFrame = { width: 30, height: 20, rgba: new Uint8ClampedArray(30 * 20 * 4).fill(200), ms: 0 };
    expect(gridFit(odd)).toBeNull();
  });

  it("칸 맞춤으로 읽어도 확대 · 위치를 바꿀 수 있다(바꾼 대로 칸 가운데를 읽는다)", () => {
    const f = screenGif();
    const fit = gridFit(f)!;
    const moved = fitFrame(f, { ...fit, x: fit.x - 0.125 }); // 한 칸 왼쪽으로
    expect(moved.width).toBe(64);
    const c = convert(f, { ...fit, x: fit.x - 0.125 });
    expect(lit(c.px[0]!)).toEqual([...EYES.keys()].map((k) => k - 1).sort((a, b) => a - b));
  });
});
