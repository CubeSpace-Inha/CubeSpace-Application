import { checkPic } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { imageToPic, type ImageFrame } from "../src/renderer/model/imageToPic";

type Px = [number, number, number, number];

function img(w: number, h: number, at: (x: number, y: number) => Px, ms = 100): ImageFrame {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba.set(at(x, y), (y * w + x) * 4);
  return { rgba, width: w, height: h, ms };
}

it("16 × 16 두 색 체크무늬는 8 × 8 두 색 그림", () => {
  const f = img(16, 16, (x, y) => (((x >> 1) + (y >> 1)) % 2 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
  const p = imageToPic([f], true);
  expect([...p.palette].sort()).toEqual(["#0000FF", "#FF0000"]);
  const px = p.frames[0].px;
  expect(new Set(px).size).toBe(2);
  expect(px[0]).not.toBe(px[1]);
  expect(px[0]).toBe(px[9]);
  expect(checkPic(p)).toBe(true);
});

it("장이 없으면(빈 디코드 결과) 꺼진 한 장짜리 올바른 그림", () => {
  const p = imageToPic([], false);
  expect(checkPic(p)).toBe(true);
  expect(p.loop).toBe(false);
  expect(p.frames).toHaveLength(1);
  expect(p.frames[0].px.every((v) => v === 0)).toBe(true);
});

it("투명한 칸은 꺼짐", () => {
  const f = img(8, 8, (x) => (x < 4 ? [0, 255, 0, 255] : [0, 0, 0, 0]));
  const p = imageToPic([f], true);
  expect(p.frames[0].px.slice(0, 8)).toEqual([1, 1, 1, 1, 0, 0, 0, 0]);
});

it("20색 이미지는 15색 이하로 줄인다", () => {
  const f = img(20, 8, (x) => [x * 12, 255 - x * 12, (x * 37) % 256, 255]);
  const p = imageToPic([f], true);
  expect(p.palette.length).toBeLessThanOrEqual(15);
  expect(p.palette.length).toBeGreaterThan(1);
  expect(checkPic(p)).toBe(true);
});

it("정사각형이 아니어도 8 × 8로 나온다", () => {
  for (const [w, h] of [
    [30, 10],
    [5, 50],
    [3, 3],
  ]) {
    const p = imageToPic([img(w, h, () => [10, 20, 30, 255])], false);
    expect(p.frames[0].px).toHaveLength(64);
    expect(p.loop).toBe(false);
    expect(checkPic(p)).toBe(true);
  }
});

it("17장이면 앞 16장, 장 시간 0은 100 ms", () => {
  const frames = Array.from({ length: 17 }, (_, i) => img(8, 8, () => [i, 0, 0, 255], i === 0 ? 0 : 40));
  const p = imageToPic(frames, true);
  expect(p.frames).toHaveLength(16);
  expect(p.frames[0].ms).toBe(100);
  expect(p.frames[1].ms).toBe(40);
});

it("모두 투명해도 결과는 checkPic을 지난다", () => {
  expect(checkPic(imageToPic([img(8, 8, () => [0, 0, 0, 0])], true))).toBe(true);
});

it("아주 어두운 칸은 불투명해도 꺼짐", () => {
  const p = imageToPic([img(8, 8, () => [1, 1, 1, 255])], true);
  expect(p.frames[0].px.every((v) => v === 0)).toBe(true);
  expect(checkPic(p)).toBe(true);
  // 어둡지만 보이는 색은 켠다
  const q = imageToPic([img(8, 8, (x) => (x < 4 ? [16, 16, 16, 255] : [0, 0, 40, 255]))], true);
  expect(q.frames[0].px.slice(0, 8)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
});
