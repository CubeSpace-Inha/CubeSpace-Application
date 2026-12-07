import { checkPic } from "@cubespace/protocol";
import { expect, it } from "vitest";
import {
  adjustFrame,
  fitFrame,
  removeBackground,
  type FrameAdjust,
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

// docs/LED아이콘_8x8_RGB.json의 chrome. "."은 꺼짐
const CHROME = ["..RRRR..", ".RRRRRR.", "GGRWWRRY", "GGWBBWYY", "GGWBBWYY", "GGGWWYYY", ".GGGYYY.", "..GGYY.."];
const CHROME_RGB: Record<string, [number, number, number]> = {
  ".": [0, 0, 0],
  R: [234, 67, 53],
  G: [52, 168, 83],
  Y: [251, 188, 5],
  B: [66, 133, 244],
  W: [245, 246, 248],
};
const CHROME_HEX: Record<string, string> = { R: "#EA4335", G: "#34A853", Y: "#FBBC05", B: "#4285F4", W: "#F5F6F8" };

// 8 × 8 아이콘을 side 크기로 그린다. 칸 한 변 scale 픽셀, 왼쪽 위로 off만큼 밀고, 칸 왼쪽 · 위에 gap 픽셀 검은 틈
const drawIcon = (side: number, scale: number, off: number, gap = 0) =>
  img(side, side, (x, y) => {
    const fx = (x - off) / scale;
    const fy = (y - off) / scale;
    const cx = Math.floor(fx);
    const cy = Math.floor(fy);
    const inside = cx >= 0 && cy >= 0 && cx < 8 && cy < 8 && fx - cx >= gap / scale && fy - cy >= gap / scale;
    return [...(inside ? CHROME_RGB[CHROME[cy][cx]] : CHROME_RGB["."]), 255] as Px;
  });

it.each([
  ["격자와 어긋난 64px", drawIcon(64, 7.5, 2)],
  ["칸 사이 틈이 있는 64px", drawIcon(64, 8, 0, 1)],
  ["격자와 어긋난 256px", drawIcon(256, 30, 8)],
])("%s 아이콘은 섞인 색 없이 원래 색으로 돌아온다", (_, f) => {
  const p = imageToPic([f], true);
  expect([...p.palette].sort()).toEqual(Object.values(CHROME_HEX).sort());
  const got = p.frames[0].px.map((v) => (v === 0 ? "." : p.palette[v - 1]));
  const want = CHROME.join("")
    .split("")
    .map((ch) => (ch === "." ? "." : CHROME_HEX[ch]));
  expect(got).toEqual(want);
});

it("보이는 픽셀이 더 많으면 색이 여러 무리로 흩어져도 켠다", () => {
  // 칸마다 투명 2열 + 서로 다른 회색 6열
  const f = img(64, 64, (x) =>
    x % 8 < 2 ? [0, 0, 0, 0] : [16 + 32 * (x % 8), 16 + 32 * (x % 8), 16 + 32 * (x % 8), 255],
  );
  expect(imageToPic([f], true).frames[0].px.every((v) => v > 0)).toBe(true);
});

it("반투명 픽셀은 알파만큼 세고, 투명과 보이는 픽셀이 반반이면 켠다", () => {
  const half = img(64, 64, (x) => (x % 8 < 5 ? [255, 255, 255, 127] : [255, 255, 255, 255]));
  expect(imageToPic([half], true).frames[0].px.every((v) => v > 0)).toBe(true);
  const even = imageToPic([img(64, 64, (x) => (x % 8 < 4 ? [0, 0, 0, 0] : [255, 0, 0, 255]))], true);
  expect(even.palette).toEqual(["#FF0000"]);
  expect(even.frames[0].px.every((v) => v === 1)).toBe(true);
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

it("배경 지우기: 모서리와 이어진 비슷한 색만 투명, 떨어진 같은 색은 남는다", () => {
  // 흰 바탕 64 × 64, 가운데 빨간 사각형(16~47), 그 안 가운데 흰 점(30~33)
  const f = img(64, 64, (x, y) => {
    const inRed = x >= 16 && x < 48 && y >= 16 && y < 48;
    const inDot = x >= 30 && x < 34 && y >= 30 && y < 34;
    return inRed && !inDot ? [255, 0, 0, 255] : [250, 250, 250, 255];
  });
  const out = removeBackground(f);
  const a = (x: number, y: number) => out.rgba[(y * 64 + x) * 4 + 3];
  expect(a(0, 0)).toBe(0);
  expect(a(20, 20)).toBe(255);
  expect(a(31, 31)).toBe(255); // 모서리와 이어지지 않은 흰 점
  expect(f.rgba[3]).toBe(255); // 입력은 그대로
});

it("배경 지우기: 투명 모서리를 지나 그 안쪽 바탕도 지운다", () => {
  const f = img(64, 64, (x, y) =>
    x < 4 || y < 4 ? [0, 0, 0, 0] : x >= 24 && x < 40 && y >= 24 && y < 40 ? [0, 0, 255, 255] : [240, 240, 240, 255],
  );
  const out = removeBackground(f);
  expect(out.rgba[(10 * 64 + 10) * 4 + 3]).toBe(0);
  expect(out.rgba[(30 * 64 + 30) * 4 + 3]).toBe(255);
});

it("배경 지우기: 모두 지워지는 단색 이미지는 그대로 둔다", () => {
  const f = img(8, 8, () => [255, 0, 0, 255]);
  expect(removeBackground(f).rgba[3]).toBe(255);
});

it("fitFrame: 가로로 긴 원본은 위아래가 투명하고, 확대 · 위치가 적용된다", () => {
  const wide = img(128, 64, (x) => (x < 64 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
  const base = fitFrame(wide, { zoom: 100, x: 0, y: 0 });
  expect([base.width, base.height]).toEqual([64, 64]);
  expect(base.rgba[(0 * 64 + 10) * 4 + 3]).toBe(0); // 맨 위 줄은 비어 있다
  expect([...base.rgba.slice((32 * 64 + 10) * 4, (32 * 64 + 10) * 4 + 4)]).toEqual([255, 0, 0, 255]);
  const zoomed = fitFrame(wide, { zoom: 200, x: 0, y: 0 });
  expect(zoomed.rgba[(0 * 64 + 10) * 4 + 3]).toBe(255); // 두 배면 위까지 찬다
  const moved = fitFrame(wide, { zoom: 100, x: 0.5, y: 0 });
  expect(moved.rgba[(32 * 64 + 10) * 4 + 3]).toBe(0); // 오른쪽으로 32px 밀려 왼쪽이 빈다
});

it("adjustFrame: 0이면 그대로, 밝기 · 대비 · 채도가 시안 필터 식을 따른다", () => {
  const f = img(1, 1, () => [100, 150, 200, 255]);
  const px = (a: Partial<FrameAdjust>) => [
    ...adjustFrame(f, { bright: 0, contrast: 0, sat: 0, ...a }).rgba.slice(0, 3),
  ];
  expect(px({})).toEqual([100, 150, 200]);
  expect(px({ bright: 50 })).toEqual([200, 255, 255]);
  expect(px({ contrast: -50 })).toEqual([128, 128, 128]);
  expect(px({ sat: -50 })).toEqual(Array(3).fill(Math.round(0.299 * 100 + 0.587 * 150 + 0.114 * 200)));
});
