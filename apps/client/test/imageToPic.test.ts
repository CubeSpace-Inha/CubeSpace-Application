import { checkPic } from "@cubespace/protocol";
import { expect, it } from "vitest";
import {
  imageToPic,
  importNote,
  insertImages,
  sortImageFiles,
  type ImageFrame,
} from "../src/renderer/model/imageToPic";
import { addColor, addFrame, blankPic, paint, setFrameMs } from "../src/renderer/model/picEdit";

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

const solid = (c: Px, ms = 0) => img(8, 8, () => c, ms);
const RED: Px = [255, 0, 0, 255],
  BLUE: Px = [0, 0, 255, 255],
  GREEN: Px = [0, 255, 0, 255];

it("빈 그림이면 넣은 장으로 바꾸고 반복은 지킨다", () => {
  const r = insertImages({ ...blankPic(), loop: false }, 0, [solid(RED), solid(BLUE)]);
  expect(r).toMatchObject({ first: 0, added: 2, cut: 0 });
  expect(r.pic.frames).toHaveLength(2);
  expect(r.pic.loop).toBe(false);
  expect(r.pic.frames[0].ms).toBe(100);
});

it("그림이 있으면 after 뒤에 끼우고, 지금 색과 칸은 그대로 둔다", () => {
  const base = paint(addColor(blankPic(), "#00FF00"), 0, 0, 2); // 팔레트 [#FFFFFF, #00FF00]
  const r = insertImages(base, 0, [solid(RED)]);
  expect(r).toMatchObject({ first: 1, added: 1, cut: 0 });
  expect(r.pic.palette.slice(0, 2)).toEqual(["#FFFFFF", "#00FF00"]);
  expect(r.pic.frames[0].px[0]).toBe(2);
  expect(r.pic.palette[r.pic.frames[1].px[0] - 1]).toBe("#FF0000");
});

it("끼우는 정지 이미지는 after 장의 시간, GIF 장은 제 시간", () => {
  const base = setFrameMs(paint(blankPic(), 0, 0, 1), 0, 400);
  const r = insertImages(base, 0, [solid(RED), solid(BLUE, 70)]);
  expect(r.pic.frames.map((f) => f.ms)).toEqual([400, 400, 70]);
});

it("팔레트가 15색이면 새 색 없이 가장 가까운 기존 색으로", () => {
  let base = paint(blankPic(), 0, 0, 1);
  for (let i = 0; i < 13; i++) base = addColor(base, "#101010");
  base = addColor(base, "#F00000"); // 15색
  const r = insertImages(base, 0, [solid(RED)]);
  expect(r.pic.palette).toEqual(base.palette);
  expect(r.pic.palette[r.pic.frames[1].px[0] - 1]).toBe("#F00000");
});

it("16장 한도를 넘는 장은 빼고 cut으로 센다", () => {
  let base = paint(blankPic(), 0, 0, 1);
  for (let i = 0; i < 14; i++) base = addFrame(base); // 15장
  const r = insertImages(base, 14, [solid(RED), solid(BLUE), solid(GREEN)]);
  expect(r).toMatchObject({ first: 15, added: 1, cut: 2 });
  expect(r.pic.frames).toHaveLength(16);
});

it("sortImageFiles는 이미지가 아닌 파일을 빼고 숫자를 크기대로 센다", () => {
  const f = (name: string, type = "image/png") => ({ name, type });
  expect(
    sortImageFiles([f("10.png"), f("memo.txt", "text/plain"), f("2.png"), f("1.gif", "image/gif")]).map((x) => x.name),
  ).toEqual(["1.gif", "2.png", "10.png"]);
});

it("importNote: 넣은 자리 · 뺀 장 · 못 읽은 파일", () => {
  const pic = blankPic();
  expect(importNote({ pic, first: 1, added: 3, cut: 0 }, 0)).toBe("이미지 3장을 2~4장에 넣었어요.");
  expect(importNote({ pic, first: 0, added: 1, cut: 2 }, 1)).toBe(
    "이미지 1장을 1장에 넣었어요. 16장까지라 2장은 뺐어요. 1장은 읽지 못했어요.",
  );
  expect(importNote({ pic, first: 15, added: 0, cut: 2 }, 0)).toBe("장은 16장까지라 더 넣지 못했어요.");
});

it("이미 팔레트에 있는 색은 다시 더하지 않는다", () => {
  let p = paint(blankPic(), 0, 0, 1);
  for (let i = 0; i < 7; i++) p = insertImages(p, 0, [solid(RED), solid(BLUE)]).pic;
  expect(p.palette).toEqual(["#FFFFFF", "#FF0000", "#0000FF"]);
  // 남은 자리가 있으니 새 색은 제 칸을 얻는다
  const r = insertImages(p, 0, [solid(GREEN)]);
  expect(r.pic.palette[r.pic.frames[1].px[0] - 1]).toBe("#00FF00");
});
