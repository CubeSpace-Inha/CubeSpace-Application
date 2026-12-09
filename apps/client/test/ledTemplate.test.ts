import { describe, expect, it } from "vitest";
import type { LedPic } from "@cubespace/protocol";
import { convertFrames, DEFAULT_PREFS, type ImageFrame } from "../src/renderer/model/imageToPic";
import { blankPic } from "../src/renderer/model/picEdit";
import { gridCells, isGridFrame, TEMPLATE_SIDE, templateFrame } from "../src/renderer/model/ledTemplate";

const at = (f: ImageFrame, x: number, y: number) =>
  Array.from(f.rgba.subarray(4 * (y * f.width + x), 4 * (y * f.width + x) + 4));

// side × side 그림에 칸(8 × 8)마다 color(cell)을 칠한다. line이면 칸 경계에 1px 선을 긋는다
function cells(side: number, color: (cell: number) => number[], line?: number[]): ImageFrame {
  const rgba = new Uint8ClampedArray(side * side * 4);
  const s = side / 8;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const edge = line && (x % s === 0 || y % s === 0);
      rgba.set(edge ? line : color(Math.floor(y / s) * 8 + Math.floor(x / s)), 4 * (y * side + x));
    }
  return { width: side, height: side, rgba, ms: 120 };
}
const RED = [255, 0, 0, 255],
  BLUE = [0, 0, 255, 255],
  OFF = [0, 0, 0, 255];
const checker = (cell: number) => (cell === 0 ? RED : cell === 63 ? BLUE : OFF);

describe("도안 내보내기", () => {
  it("빈 그림이면 칸 선만 있는 256 × 256 도안이다", () => {
    const f = templateFrame(blankPic(), 0);
    expect([f.width, f.height]).toEqual([TEMPLATE_SIDE, TEMPLATE_SIDE]);
    expect(at(f, 16, 16)).toEqual(OFF); // 칸 가운데는 꺼짐
    expect(at(f, 32, 16)[3]).toBe(255);
    expect(at(f, 32, 16).slice(0, 3)).not.toEqual([0, 0, 0]); // 칸 경계 선
  });

  it("고른 장의 그림을 칸마다 채운다", () => {
    const pic: LedPic = {
      loop: true,
      palette: ["#FF0000", "#00FF00"],
      frames: [
        { ms: 100, px: Array<number>(64).fill(0) },
        { ms: 100, px: Array.from({ length: 64 }, (_, i) => (i === 9 ? 2 : i === 0 ? 1 : 0)) },
      ],
    };
    const f = templateFrame(pic, 1);
    expect(at(f, 16, 16)).toEqual(RED); // 칸 0
    expect(at(f, 48, 48)).toEqual([0, 255, 0, 255]); // 칸 9 (1, 1)
    expect(at(f, 80, 16)).toEqual(OFF);
  });

  it("내보낸 도안은 도안으로 읽히고 같은 그림이 된다", () => {
    const pic: LedPic = {
      loop: true,
      palette: ["#FF0000", "#0000FF"],
      frames: [{ ms: 100, px: Array.from({ length: 64 }, (_, i) => (i === 0 ? 1 : i === 63 ? 2 : 0)) }],
    };
    const f = templateFrame(pic, 0);
    expect(isGridFrame(f)).toBe(true);
    const c = convertFrames([f], DEFAULT_PREFS, {}, blankPic(), true);
    expect(c.palette).toEqual(["#FF0000", "#0000FF"]);
    expect(c.px[0]![0]).toBe(1);
    expect(c.px[0]![63]).toBe(2);
    expect(c.px[0]!.filter(Boolean)).toHaveLength(2);
  });
});

describe("도안 읽기", () => {
  it("칸마다 한 색인 정사각 그림(8의 배수, 칸 선 있어도)을 도안으로 본다", () => {
    expect(isGridFrame(cells(8, checker))).toBe(true);
    expect(isGridFrame(cells(64, checker))).toBe(true);
    expect(isGridFrame(cells(256, checker, [60, 60, 60, 255]))).toBe(true);
  });

  it("정사각이 아니거나 8의 배수가 아니거나 칸 안 색이 섞이면 도안이 아니다", () => {
    expect(isGridFrame({ ...cells(8, checker), width: 16, height: 4 })).toBe(false);
    expect(isGridFrame({ width: 1, height: 1, rgba: new Uint8ClampedArray(RED), ms: 0 })).toBe(false);
    expect(isGridFrame(cells(48, checker))).toBe(true);
    expect(isGridFrame({ ...cells(8, checker), width: 4, height: 4, rgba: new Uint8ClampedArray(64) })).toBe(false);
    const photo = cells(64, checker);
    photo.rgba.set([200, 10, 10, 255], 4 * (2 * 64 + 3)); // 칸 0 안의 다른 색
    expect(isGridFrame(photo)).toBe(false);
  });

  it("칸 가운데 색을 그대로 읽는다(배경 지우기 · 확대를 건너뛴다)", () => {
    const f = cells(256, checker, [60, 60, 60, 255]);
    const g = gridCells(f);
    expect([g.width, g.height]).toEqual([64, 64]);
    const c = convertFrames([f], { ...DEFAULT_PREFS, all: { ...DEFAULT_PREFS.all, zoom: 300 } }, {}, blankPic(), true);
    expect(c.px[0]![0]).toBe(1);
    expect(c.px[0]![63]).toBe(2);
    expect(c.px[0]!.filter(Boolean)).toHaveLength(2);
    expect(c.palette).toEqual(["#FF0000", "#0000FF"]);
  });
});
