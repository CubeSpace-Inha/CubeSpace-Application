import { expect, it } from "vitest";
import { nextBackoff } from "../src/supervisor";

it("붙기만 하는 자식은 2초, 띄우는 자식은 30초까지 간격을 늘린다", () => {
  expect(nextBackoff(1000, true)).toBe(2000);
  expect(nextBackoff(2000, true)).toBe(2000);
  expect(nextBackoff(16000, false)).toBe(30000);
});
