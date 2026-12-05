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
  it("none은 빈 도안(8줄 0), 잘못된 값은 ? 도안", () => {
    expect(glyphRows("none")).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(glyphRows("none")).not.toEqual(glyphRows("?"));
    expect(ledLine(3, { cubeId: "E5:F6", glyph: "none", color: "#FFFFFF", blink: false }, 0)).toBe(
      "led,3,FFFFFF,0,0000000000000000\n",
    );
  });
  it("led 줄", () => {
    expect(ledLine(2, { cubeId: "E5:F6", glyph: "1", color: "#FFDC00", blink: false }, 0)).toMatch(
      /^led,2,FFDC00,0,[0-9A-F]{16}\n$/,
    );
  });
  it("줄 수가 틀린 도안도 8줄로 맞춘다", () => {
    expect(glyphRows(["#"])).toEqual([0x80, 0, 0, 0, 0, 0, 0, 0]);
    expect(glyphRows(Array(10).fill("#"))).toHaveLength(8);
    for (const g of [["#", "#", "#"], Array(10).fill("#")]) {
      expect(ledLine(1, { cubeId: "a", glyph: g, color: "#FFFFFF", blink: true }, 0)).toMatch(/,[0-9A-F]{16}\n$/);
    }
  });
  it("숫자가 아니면 물음표", () => {
    for (const g of ["", "12", "x"]) expect(glyphRows(g)).toEqual(glyphRows("?"));
  });
  it("숫자 1~9가 받은 큐브 코드와 같다", () => {
    const digits = [0x2c97, 0x73e7, 0x73cf, 0x5bc9, 0x79cf, 0x79ef, 0x7249, 0x7bef, 0x7bcf];
    digits.forEach((v, i) => {
      const want = [0, ...Array.from({ length: 5 }, (_, y) => ((v >> (12 - y * 3)) & 7) << 3), 0, 0];
      expect(glyphRows(String(i + 1))).toEqual(want);
    });
  });
  it("방향 90도가 줄까지 이어진다", () => {
    const line = ledLine(0, { cubeId: "a", glyph: ["#"], color: "#000000", blink: false }, 90);
    expect(line).toBe("led,0,000000,0,0000000000000080\n");
  });
});
