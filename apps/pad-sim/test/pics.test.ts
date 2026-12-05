import { expect, it } from "vitest";
import type { LedPic } from "@cubespace/protocol";
import { createPics } from "../src/pics";

const PIC: LedPic = { loop: true, palette: ["#FF0000"], frames: [{ ms: 100, px: Array(64).fill(1) }] };

it("장면 0은 지금 그림, 저장 장면은 따로 두고, 캐릭터 장면은 버리되 code 0을 준다", () => {
  const p = createPics(() => 7);
  expect(p.put("a", 0, PIC)).toBe(0);
  expect(p.live("a")).toEqual({ pic: PIC, at: 7 });
  expect(p.put("a", 5, PIC)).toBe(0);
  expect(p.put("a", 100, PIC)).toBe(0);
  expect([...p.scenes("a").keys()]).toEqual([5]);
  expect(p.live("b")).toBeNull();
});

it("지우기: 0은 지금 그림, 255는 모두, 그 밖은 그 장면", () => {
  const p = createPics();
  p.put("a", 0, PIC);
  p.put("a", 5, PIC);
  p.put("a", 9, PIC);
  expect(p.clear("a", 0)).toBe(0);
  expect(p.live("a")).toBeNull();
  p.clear("a", 5);
  expect([...p.scenes("a").keys()]).toEqual([9]);
  p.put("a", 0, PIC);
  p.clear("a", 255);
  expect(p.scenes("a").size).toBe(0);
  expect(p.live("a")).toBeNull();
});

it("led는 지금 그림을 지우지 않는다: pad-usb가 그림이 떠 있는 동안 led를 큐브에 보내지 않는다. picClear(0)은 지운다", () => {
  const p = createPics();
  expect(p.receive("pic", { cubeId: "a", scene: 0, pic: PIC })).toEqual({ cubeId: "a", scene: 0, code: 0 });
  expect(p.receive("led", { cubeId: "a", glyph: "A", color: "#FFFFFF", blink: false })).toBeNull();
  expect(p.live("a")?.pic).toEqual(PIC);
  expect(p.receive("picClear", { cubeId: "a", scene: 0 })).toEqual({ cubeId: "a", scene: 0, code: 0 });
  expect(p.live("a")).toBeNull();
});
