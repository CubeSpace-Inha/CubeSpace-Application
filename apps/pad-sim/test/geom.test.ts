import { expect, it, vi } from "vitest";
import { MOVE_MS, throttle, toMm } from "../src/renderer/geom";

it("패드 비율을 mm로: 가운데는 100, 66.67", () => expect(toMm(0.5, 0.5)).toEqual([100, 66.67]));

it("가장자리는 안쪽으로 가둔다", () => expect(toMm(-1, 2)).toEqual([16, 120]));

it("옮기는 동안은 50 ms에 한 번, 마지막 자리는 꼭 보낸다", () => {
  vi.useFakeTimers();
  const got: number[] = [];
  const f = throttle((n: number) => got.push(n), MOVE_MS);
  f(1);
  f(2);
  f(3);
  expect(got).toEqual([1]);
  vi.advanceTimersByTime(50);
  expect(got).toEqual([1, 3]);
  vi.useRealTimers();
});
