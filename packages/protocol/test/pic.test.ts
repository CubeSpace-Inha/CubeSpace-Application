import { describe, expect, it } from "vitest";
import {
  checkPic,
  crc16,
  decodePic,
  encodePic,
  frameAt,
  isStoredScene,
  picKey,
  rotatePic,
  SCENES,
  type LedPic,
} from "../src";

// 펌웨어 host_test/test_pic.cpp의 make_pic과 같은 그림
const SAMPLE: LedPic = {
  loop: false,
  palette: ["#FF0000", "#102030"],
  frames: [
    { ms: 100, px: [1, ...Array(63).fill(0)] },
    { ms: 300, px: [...Array(63).fill(0), 2] },
  ],
};

describe("pic", () => {
  it("crc16은 CCITT-FALSE: '123456789' → 0x29B1", () => {
    expect(crc16(new TextEncoder().encode("123456789"))).toBe(0x29b1);
  });

  it("picKey는 CRC-16이 같은 다른 그림도 가른다", () => {
    const one = (color: string): LedPic => ({
      loop: false,
      palette: [color],
      frames: [{ ms: 100, px: Array(64).fill(1) }],
    });
    const red = one("#FF0000");
    const purple = one("#771080");
    expect([crc16(encodePic(red)), crc16(encodePic(purple))]).toEqual([0x1ffd, 0x1ffd]);
    expect(picKey(red)).not.toBe(picKey(purple));
    expect(picKey(red)).toBe(picKey(one("#FF0000")));
  });

  it("펌웨어 견본과 바이트가 같다", () => {
    const want = [1, 0, 2, 2, 255, 0, 0, 0x10, 0x20, 0x30, 100, 0, 0x2c, 0x01, 0x10, ...Array(62).fill(0), 0x02];
    const got = encodePic(SAMPLE);
    expect(got.length).toBe(78);
    expect([...got]).toEqual(want);
  });

  it("decodePic(encodePic(x))는 x, loop면 flags 1", () => {
    expect(decodePic(encodePic(SAMPLE))).toEqual(SAMPLE);
    const loop = { ...SAMPLE, loop: true };
    expect(encodePic(loop)[1]).toBe(1);
    expect(decodePic(encodePic(loop))).toEqual(loop);
  });

  it("decodePic은 버전 · 색 수 0/16 · 장 17 · 시간 0 · 팔레트 밖 칸 · 길이 불일치를 null로", () => {
    const good = encodePic(SAMPLE);
    const mod = (f: (b: Uint8Array) => void) => {
      const b = good.slice();
      f(b);
      return decodePic(b);
    };
    expect(mod((b) => (b[0] = 2))).toBeNull();
    expect(mod((b) => (b[2] = 0))).toBeNull();
    expect(mod((b) => (b[2] = 16))).toBeNull();
    expect(mod((b) => (b[3] = 17))).toBeNull();
    expect(mod((b) => ((b[12] = 0), (b[13] = 0)))).toBeNull();
    expect(mod((b) => (b[14] = 0x30))).toBeNull(); // 색 번호 3 > 색 수 2
    expect(decodePic(good.slice(0, 77))).toBeNull();
    expect(decodePic(new Uint8Array(3))).toBeNull();
  });

  it("checkPic은 #RRGGBB가 아닌 색 · 64칸이 아닌 장을 거절하고, 15색 16장(593바이트)은 받는다", () => {
    expect(checkPic(SAMPLE)).toBe(true);
    expect(checkPic({ ...SAMPLE, palette: ["red", "#102030"] })).toBe(false);
    expect(checkPic({ ...SAMPLE, frames: [{ ms: 100, px: [1] }] })).toBe(false);
    expect(checkPic({ ...SAMPLE, frames: [{ ms: 0, px: Array(64).fill(0) }] })).toBe(false);
    expect(checkPic({ ...SAMPLE, frames: [{ ms: 100, px: Array(64).fill(3) }] })).toBe(false);
    expect(checkPic(null)).toBe(false);
    const big: LedPic = {
      loop: true,
      palette: Array.from({ length: 15 }, (_, i) => `#0000${(i + 1).toString(16).toUpperCase().padStart(2, "0")}`),
      frames: Array.from({ length: 16 }, () => ({ ms: 65535, px: Array.from({ length: 64 }, (_, i) => i % 16) })),
    };
    expect(checkPic(big)).toBe(true);
    expect(encodePic(big).length).toBe(593);
    expect(decodePic(encodePic(big))).toEqual(big);
  });

  it("rotatePic: 0도는 그대로, 90도면 칸 0이 칸 56으로, 90 뒤 270이면 제자리", () => {
    expect(rotatePic(SAMPLE, 0)).toEqual(SAMPLE);
    expect(rotatePic(SAMPLE, 90).frames[0].px[56]).toBe(1);
    expect(rotatePic(SAMPLE, 90).frames[0].px[0]).toBe(0);
    expect(rotatePic(rotatePic(SAMPLE, 90), 270)).toEqual(SAMPLE);
  });

  it("frameAt: SAMPLE은 0→0, 150→1, 1000→1(마지막 장에서 멈춤), loop면 450→0", () => {
    expect(frameAt(SAMPLE, 0)).toBe(0);
    expect(frameAt(SAMPLE, 150)).toBe(1);
    expect(frameAt(SAMPLE, 1000)).toBe(1);
    expect(frameAt({ ...SAMPLE, loop: true }, 450)).toBe(0);
  });

  it("SCENES 번호는 정확히 1~6 · 8~14 · 22~26 · 30~35 · 40~44(29개), isStoredScene(0 · 7 · 255)은 false", () => {
    // prettier-ignore
    const want = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 22, 23, 24, 25, 26, 30, 31, 32, 33, 34, 35, 40, 41, 42, 43, 44];
    expect(SCENES.map((s) => s.scene)).toEqual(want);
    expect(want.length).toBe(29);
    for (const n of want) expect(isStoredScene(n)).toBe(true);
    for (const n of [0, 7, 255]) expect(isStoredScene(n)).toBe(false);
  });
});
