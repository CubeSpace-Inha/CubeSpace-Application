import { describe, expect, it } from "vitest";
import { cubeId, out, parseLine } from "../src/lines";

describe("parseLine", () => {
  it("F 줄은 77개 mV를 읽고, 개수가 다르면 버린다", () => {
    expect(parseLine("F,123," + Array(77).fill(5).join(","))).toEqual({ k: "F", ms: 123, mv: Array(77).fill(5) });
    expect(parseLine("F,1,2,3")).toBeNull();
  });
  it("E·C·B·A·H·# 줄", () => {
    expect(parseLine("E,2,9,turn_r")).toEqual({ k: "E", slot: 2, seq: 9, ev: "turn_r" });
    expect(parseLine("E,2,9,bogus")).toBeNull();
    expect(parseLine("C,4,up,A1B2C3D4E5F6")).toEqual({ k: "C", slot: 4, up: true, mac: "A1B2C3D4E5F6" });
    expect(parseLine("C,4,down")).toEqual({ k: "C", slot: 4, up: false });
    expect(parseLine("B,3,3700")).toEqual({ k: "B", slot: 3, mv: 3700 });
    expect(parseLine("A,500,1,7,-12,30")).toEqual({ k: "A", ms: 500, slot: 1, seq: 7, ax: -12, ay: 30 });
    expect(parseLine("H,1.0.0,AABBCCDDEEFF,0,1,2,3,4,5,6")).toEqual({
      k: "H",
      fw: "1.0.0",
      mac: "AABBCCDDEEFF",
      zero: [0, 1, 2, 3, 4, 5, 6],
    });
    expect(parseLine("#boot ok")).toEqual({ k: "#", text: "boot ok" });
  });
  it("잡글·범위 밖 칸·줄 끝 CR은 처리한다", () => {
    expect(parseLine("rst:0x1 (POWERON)")).toBeNull();
    expect(parseLine("E,7,1,placed")).toBeNull();
    expect(parseLine("B,1,abc")).toBeNull();
    expect(parseLine("E,2,9,tap2\r")).toEqual({ k: "E", slot: 2, seq: 9, ev: "tap2" });
  });
});

describe("out", () => {
  it("PC → 패드 줄", () => {
    expect(out.hello()).toBe("hello\n");
    expect(out.ack(2)).toBe("ack,2\n");
    expect(out.unlink(3)).toBe("unlink,3\n");
    expect(out.ident(1, 800)).toBe("ident,1,800\n");
    expect(out.led(1, "FFDC00", true, [0x18, 0x3c, 0x7e, 0xff, 0xff, 0x7e, 0x3c, 0x18])).toBe(
      "led,1,FFDC00,1,183C7EFFFF7E3C18\n",
    );
    expect(out.frame(".".repeat(384))).toBe("W" + ".".repeat(384) + "\n");
  });
});

describe("cubeId", () => {
  it("MAC 끝 두 바이트를 앱의 mac4 꼴로", () => {
    expect(cubeId("A1B2C3D4E5F6")).toBe("E5:F6");
    expect(cubeId("a1b2c3d4e5f6")).toBe("E5:F6");
  });
});
