import { checkPic } from "@cubespace/protocol";
import { expect, it } from "vitest";
import {
  addColor,
  addFrame,
  blankPic,
  dupFrame,
  paint,
  removeColor,
  removeFrame,
  setColor,
  setFrameMs,
} from "../src/renderer/model/picEdit";

it("빈 그림은 1색 1장 모두 꺼짐이고 checkPic을 지난다", () => {
  const p = blankPic();
  expect(checkPic(p)).toBe(true);
  expect(p.palette).toEqual(["#FFFFFF"]);
  expect(p.frames).toHaveLength(1);
  expect(p.frames[0].px.every((v) => v === 0)).toBe(true);
});

it("paint는 한 칸만 바꾸고 원본은 그대로", () => {
  const p = blankPic();
  const q = paint(p, 0, 9, 1);
  expect(q.frames[0].px[9]).toBe(1);
  expect(q.frames[0].px.filter((v) => v).length).toBe(1);
  expect(p.frames[0].px[9]).toBe(0);
  expect(checkPic(q)).toBe(true);
});

it("장은 16장까지, 마지막 한 장은 남긴다", () => {
  let p = blankPic();
  for (let i = 0; i < 20; i++) p = addFrame(p);
  expect(p.frames).toHaveLength(16);
  expect(dupFrame(p, 0).frames).toHaveLength(16);
  expect(checkPic(p)).toBe(true);
  expect(removeFrame(blankPic(), 0).frames).toHaveLength(1);
});

it("dupFrame은 바로 뒤에 같은 장을 끼운다", () => {
  const p = addFrame(paint(blankPic(), 0, 3, 1));
  const q = dupFrame(p, 0);
  expect(q.frames).toHaveLength(3);
  expect(q.frames[1].px[3]).toBe(1);
  expect(q.frames[1].px).not.toBe(q.frames[0].px);
});

it("removeFrame은 그 장을 뺀다", () => {
  const p = addFrame(paint(blankPic(), 0, 3, 1));
  const q = removeFrame(p, 0);
  expect(q.frames).toHaveLength(1);
  expect(q.frames[0].px[3]).toBe(0);
});

it("장 시간은 1~65535로 자른다", () => {
  const p = blankPic();
  expect(setFrameMs(p, 0, 0).frames[0].ms).toBe(1);
  expect(setFrameMs(p, 0, 99999).frames[0].ms).toBe(65535);
  expect(setFrameMs(p, 0, 250).frames[0].ms).toBe(250);
  expect(checkPic(setFrameMs(p, 0, -5))).toBe(true);
});

it("색은 15색까지, 대문자로 저장", () => {
  let p = blankPic();
  for (let i = 0; i < 20; i++) p = addColor(p, "#abcdef");
  expect(p.palette).toHaveLength(15);
  expect(p.palette[1]).toBe("#ABCDEF");
  expect(setColor(p, 0, "#00ff00").palette[0]).toBe("#00FF00");
  expect(checkPic(p)).toBe(true);
});

it("removeColor는 그 색 칸을 끄고 뒤 번호를 당기며 마지막 한 색은 남긴다", () => {
  let p = addColor(addColor(blankPic(), "#111111"), "#222222");
  p = paint(paint(paint(p, 0, 0, 1), 0, 1, 2), 0, 2, 3);
  const q = removeColor(p, 1);
  expect(q.palette).toEqual(["#FFFFFF", "#222222"]);
  expect(q.frames[0].px.slice(0, 3)).toEqual([1, 0, 2]);
  expect(checkPic(q)).toBe(true);
  expect(removeColor(blankPic(), 0).palette).toHaveLength(1);
});
