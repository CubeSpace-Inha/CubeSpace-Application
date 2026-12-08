import { checkPic } from "@cubespace/protocol";
import { expect, it } from "vitest";
import {
  addColor,
  addFrame,
  blankPic,
  dupFrame,
  isBlankPic,
  moveFrame,
  msText,
  nextColor,
  paint,
  prevFrameIndex,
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

it("moveFrame은 장을 옮기고, 같은 자리 · 범위 밖은 그대로", () => {
  let p = blankPic();
  p = addFrame(addFrame(p)); // 3장
  p = paint(paint(p, 1, 0, 1), 2, 1, 1);
  const m = moveFrame(p, 2, 0);
  expect(m.frames[0].px[1]).toBe(1);
  expect(m.frames[2].px[0]).toBe(1);
  expect(moveFrame(p, 1, 1)).toBe(p);
  expect(moveFrame(p, 0, 3)).toBe(p);
  expect(moveFrame(p, -1, 0)).toBe(p);
});

it("isBlankPic은 모든 장이 꺼졌을 때만 참", () => {
  expect(isBlankPic(addFrame(blankPic()))).toBe(true);
  expect(isBlankPic(paint(addFrame(blankPic()), 1, 63, 1))).toBe(false);
});

it("prevFrameIndex: 앞 장, 1장이면 반복 · 2장 이상일 때만 마지막 장", () => {
  const two = addFrame(blankPic());
  expect(prevFrameIndex(two, 1)).toBe(0);
  expect(prevFrameIndex(two, 0)).toBe(1);
  expect(prevFrameIndex({ ...two, loop: false }, 0)).toBe(-1);
  expect(prevFrameIndex(blankPic(), 0)).toBe(-1);
});

it("msText: 100 배수는 소수 한 자리, 아니면 필요한 만큼", () => {
  expect(msText(400)).toBe("0.4초");
  expect(msText(1000)).toBe("1.0초");
  expect(msText(70)).toBe("0.07초");
  expect(msText(1250)).toBe("1.25초");
  expect(msText(1)).toBe("0.001초");
});

it("nextColor: 목록에서 아직 없는 첫 색, 모두 있으면 첫 색", () => {
  expect(nextColor(["#FFFFFF"])).toBe("#FF3B30");
  expect(nextColor(["#ffffff", "#ff3b30"])).toBe("#FF9500");
  const all = [
    "#FF3B30",
    "#FF9500",
    "#FFCC00",
    "#34C759",
    "#00C7BE",
    "#007AFF",
    "#AF52DE",
    "#FF2D55",
    "#5AC8FA",
    "#5856D6",
    "#A2845E",
    "#FFFFFF",
    "#8E8E93",
    "#30B0C7",
    "#FFD60A",
  ];
  expect(nextColor(all)).toBe("#FF3B30");
});

import {
  fill,
  mirrorOf,
  paintCells,
  usedColors,
  compactPic,
  addPaletteColor,
  recentColors,
  pushRecent,
} from "../src/renderer/model/picEdit";
it("채우기는 상하좌우 연결만 칠하고 대칭은 같은 행이다", () => {
  const p = paintCells({ ...blankPic(), palette: ["#111111", "#222222"] }, 0, [0, 1, 2, 3, 4, 5, 6, 7, 8, 17], 1);
  const q = fill(p, 0, 0, 2);
  expect(q.frames[0].px.slice(0, 9)).toEqual(Array(9).fill(2));
  expect(q.frames[0].px[17]).toBe(1);
  expect(fill(q, 0, 0, 2)).toBe(q);
  expect([mirrorOf(0), mirrorOf(19)]).toEqual([7, 20]);
});
it("모든 장의 사용 색만 저장하고 번호를 다시 매긴다", () => {
  const p = paint(paint(addFrame({ ...blankPic(), palette: ["#111111", "#222222", "#333333"] }), 0, 0, 3), 1, 2, 1);
  expect(usedColors(p)).toEqual([1, 3]);
  const q = compactPic(p);
  expect(q.palette).toEqual(["#111111", "#333333"]);
  expect(q.frames[0].px[0]).toBe(2);
  expect(q.frames[1].px[2]).toBe(1);
  expect(compactPic(blankPic())).toEqual(blankPic());
});
it("15색에서 남는 색 정리 · 최근 10색 · 대소문자 중복", () => {
  const p = {
    ...blankPic(),
    palette: Array.from({ length: 15 }, (_, i) => "#" + (i + 10).toString(16).padStart(6, "0")),
  };
  expect(addPaletteColor(p, "#00000A")).toEqual({ pic: p, index: 1 });
  const q = addPaletteColor(p, "#abcfde");
  expect(q.index).toBe(2);
  expect(q.pic.palette.at(-1)).toBe("#ABCFDE");
  expect(recentColors(p, [])).toEqual([]);
  expect(recentColors(paint(q.pic, 0, 0, 1), ["#ABCFDE", "#FFFFFF"])).toEqual([
    { hex: "#ABCFDE", index: 2 },
    { hex: "#FFFFFF", index: 0 },
  ]);
  expect(pushRecent(["#abcdef", "#FFFFFF"], "#ABCDEF")).toEqual(["#ABCDEF", "#FFFFFF"]);
});
it("사용 중 색과 다른 그림의 색도 최근 사용 순서대로 중복 없이 10개까지 보인다", () => {
  const p = paint(addColor(blankPic(), "#FF0000"), 0, 0, 2);
  const other = Array.from({ length: 10 }, (_, i) => "#" + String(i).padStart(6, "0"));
  const history = [other[0], "#ff0000", "#FF0000", ...other.slice(1)];
  const colors = recentColors(p, history);
  expect(colors.map((c) => c.hex)).toEqual([other[0], "#FF0000", ...other.slice(1, 9)]);
  expect(colors[0].index).toBe(0);
  expect(colors[1].index).toBe(2);
  expect(pushRecent(history, "#FF0000")).toEqual(["#FF0000", ...other.slice(0, 9)]);
});
