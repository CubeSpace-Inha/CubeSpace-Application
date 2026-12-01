import { describe, expect, it } from "vitest";
import { glyphRows, ledLine, rotateRows } from "../src/glyph";

const rev8 = (b: number) => parseInt(b.toString(2).padStart(8, "0").split("").reverse().join(""), 2);

describe("glyph", () => {
  const arrowUp = [0x18, 0x3c, 0x7e, 0xff, 0x18, 0x18, 0x18, 0x18];
  it("방향만큼 돌린다", () => {
    expect(rotateRows(arrowUp, 0)).toEqual(arrowUp);
    const corner = [0x80, 0, 0, 0, 0, 0, 0, 0];
    expect(rotateRows(corner, 90)).toEqual([0, 0, 0, 0, 0, 0, 0, 0x80]);
    expect(rotateRows(corner, 270)).toEqual([0x01, 0, 0, 0, 0, 0, 0, 0]);
    expect(rotateRows(rotateRows(arrowUp, 90), 270)).toEqual(arrowUp);
    expect(rotateRows(arrowUp, 180)).toEqual([...arrowUp].reverse().map(rev8));
  });
  it("도안을 만든다", () => {
    expect(glyphRows("off")[0]).toBe(0b10000001);
    expect(glyphRows("1")).toHaveLength(8);
    expect(glyphRows("8").slice(1, 6)).toEqual([0x38, 0x28, 0x38, 0x28, 0x38]);
    expect(glyphRows(["#.......", ...Array(7).fill("........")])[0]).toBe(0x80);
  });
  it("led 줄", () => {
    expect(ledLine(2, { cubeId: "E5:F6", glyph: "1", color: "#FFDC00", blink: false }, 0)).toMatch(
      /^led,2,FFDC00,0,[0-9A-F]{16}\n$/,
    );
  });
});
