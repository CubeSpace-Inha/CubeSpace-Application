import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bindWindow, PICK_3X3, unbind } from "../src/bind";
import { relayout } from "../src/store";
import { B, rig } from "./rig";

// 3 × 3 고르기를 꺼 두면(bind.ts PICK_3X3) 묶은 창은 고르기를 기다리지 않고 곧바로 나누기에 든다

let r: Awaited<ReturnType<typeof rig>>;
beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
});
afterEach(() => vi.useRealTimers());

it.skipIf(PICK_3X3)("3 × 3이 꺼져 있으면 묶어도 pick이 없고 창이 곧바로 나누기에 든다", () => {
  r.store.change((s) => {
    unbind(s, s.cubes[1]!);
    bindWindow(s, s.cubes[1]!, "w3");
    relayout(s);
  });
  r.pad.send("cube", { id: B, xy: [190, 10] });
  vi.advanceTimersByTime(5000);
  expect(r.cube(B).pick).toBeUndefined();
  expect(r.store.get().layout.find((p) => p.window === "w3")?.rect).toBeDefined();
  expect(r.pad.sent("padGrid")).toEqual([]);
  expect(r.pad.sent("padBloom")).toEqual([]);
});
