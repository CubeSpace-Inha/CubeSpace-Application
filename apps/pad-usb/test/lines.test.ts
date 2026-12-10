import { describe, expect, it } from "vitest";
import { cubeId, out, parseLine } from "../src/lines";

describe("parseLine", () => {
  it("F 줄은 77개 mV를 읽고, 개수가 다르면 버린다", () => {
    expect(parseLine("F,123," + Array(77).fill(5).join(","))).toEqual({ k: "F", ms: 123, mv: Array(77).fill(5) });
    expect(parseLine("F,1,2,3")).toBeNull();
  });
  it("E·C·B·A·H·# 줄", () => {
    expect(parseLine("E,2,9,tap3")).toEqual({ k: "E", slot: 2, seq: 9, ev: "tap3" });
    expect(parseLine("E,2,9,turn_r")).toBeNull(); // 90도 돌리기는 다이얼로 바뀌었다
    expect(parseLine("E,2,9,bogus")).toBeNull();
    expect(parseLine("C,4,up,A1B2C3D4E5F6")).toEqual({ k: "C", slot: 4, up: true, mac: "A1B2C3D4E5F6" });
    expect(parseLine("C,4,down")).toEqual({ k: "C", slot: 4, up: false });
    expect(parseLine("B,3,7,3700,42,1")).toEqual({ k: "B", slot: 3, seq: 7, mv: 3700, pct: 42, state: 1 });
    expect(parseLine("B,3,7,3700")).toBeNull();
    expect(parseLine("B,3,3700,42,1")).toBeNull(); // 옛 형식(순번 없음)은 칸 수가 모자라 버린다
    expect(parseLine("B,3,7,3700,42,3")).toBeNull();
    expect(parseLine("B,3,7,3700,101,0")).toBeNull(); // %는 0..100
    expect(parseLine("B,3,7,3700,-1,0")).toBeNull();
    expect(parseLine("B,3,7,-5,42,0")).toBeNull();
    expect(parseLine("B,3,-1,3700,42,0")).toBeNull(); // seq ≥ 0
    expect(parseLine("A,500,1,7,-12,30")).toEqual({ k: "A", ms: 500, slot: 1, seq: 7, ax: -12, ay: 30 });
    expect(parseLine("H,1.0.0,AABBCCDDEEFF,0,1,2,3,4,5,6")).toEqual({
      k: "H",
      fw: "1.0.0",
      mac: "AABBCCDDEEFF",
      zero: [0, 1, 2, 3, 4, 5, 6],
    });
    expect(parseLine("#boot ok")).toEqual({ k: "#", text: "boot ok" });
  });
  it("E 줄 tap1 · K 줄(옆 버튼 누른 횟수 uint8)", () => {
    expect(parseLine("E,3,4,tap1")).toEqual({ k: "E", slot: 3, seq: 4, ev: "tap1" });
    expect(parseLine("K,7")).toEqual({ k: "K", n: 7 });
    expect(parseLine("K,255\r")).toEqual({ k: "K", n: 255 });
    expect(parseLine("K,256")).toBeNull();
    expect(parseLine("K,-1")).toBeNull();
    expect(parseLine("K")).toBeNull();
    expect(parseLine("K,1,2")).toBeNull();
  });
  it("D 줄: 다이얼 단계 −2..2", () => {
    expect(parseLine("D,2,9,-2")).toEqual({ k: "D", slot: 2, seq: 9, level: -2 });
    expect(parseLine("D,2,10,0\r")).toEqual({ k: "D", slot: 2, seq: 10, level: 0 });
    expect(parseLine("D,2,9,3")).toBeNull();
    expect(parseLine("D,2,-1,1")).toBeNull(); // seq는 음수가 아니다
    expect(parseLine("D,2,9")).toBeNull();
    expect(parseLine("D,7,9,1")).toBeNull();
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
    expect(out.ping()).toBe("ping\n");
    expect(out.ack(2)).toBe("ack,2\n");
    expect(out.unlink(3)).toBe("unlink,3\n");
    expect(out.ident(1, 800)).toBe("ident,1,800\n");
    expect(out.led(1, "FFDC00", true, [0x18, 0x3c, 0x7e, 0xff, 0xff, 0x7e, 0x3c, 0x18])).toBe(
      "led,1,FFDC00,1,183C7EFFFF7E3C18\n",
    );
    expect(out.error(2, true)).toBe("error,2,1\n");
    expect(out.error(2, false)).toBe("error,2,0\n");
    expect(out.frame(".".repeat(384))).toBe("W" + ".".repeat(384) + "\n");
    expect(out.bright(60)).toBe("bright,60\n"); // 펌웨어 pad_lines.h가 0~100만 받는다
    expect([out.bright(150), out.bright(-3), out.bright(42.6)]).toEqual(["bright,100\n", "bright,0\n", "bright,43\n"]);
    // 펌웨어 pad_lines.h는 단계 1 ~ 8만 받는다
    expect([out.cbright(2, 5), out.cbright(1, 0), out.cbright(6, 9)]).toEqual([
      "cbright,2,5\n",
      "cbright,1,1\n",
      "cbright,6,8\n",
    ]);
  });
});

describe("cubeId", () => {
  it("MAC 끝 두 바이트를 앱의 mac4 꼴로", () => {
    expect(cubeId("A1B2C3D4E5F6")).toBe("E5:F6");
    expect(cubeId("a1b2c3d4e5f6")).toBe("E5:F6");
  });
  it("패드 펌웨어가 보내는 콜론 있는 소문자 MAC도 같은 id", () => {
    expect(cubeId("a1:b2:c3:d4:e5:f6")).toBe("E5:F6");
    expect(cubeId("A1-B2-C3-D4-E5-F6")).toBe("E5:F6");
    const l = parseLine("C,1,up,aa:bb:cc:dd:ee:ff");
    expect(l).toEqual({ k: "C", slot: 1, up: true, mac: "aa:bb:cc:dd:ee:ff" });
    expect(cubeId((l as { mac: string }).mac)).toBe("EE:FF");
  });
});
