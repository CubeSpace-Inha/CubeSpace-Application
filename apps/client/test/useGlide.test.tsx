import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Seg } from "../src/renderer/parts/Seg";

// jsdom은 자리를 재지 않고 animate도 없다: 단추 자리는 (순서 × 100 + off, 0, 80 × 30)으로 꾸민다
let off = 0;
const animate = vi.fn();
const had = HTMLElement.prototype.animate;
beforeEach(() => {
  off = 0;
  animate.mockClear();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const i = [...(this.parentElement?.children ?? [])].indexOf(this);
    return { left: i * 100 + off, top: 0, width: 80, height: 30 } as DOMRect;
  });
  HTMLElement.prototype.animate = animate;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  HTMLElement.prototype.animate = had;
});

const OPTS = [
  ["a", "가"],
  ["b", "나"],
] as const;
const seg = (value: "a" | "b") => <Seg label="범위" options={OPTS} value={value} onChange={() => {}} />;

it("고른 것이 그대로면 자리가 바뀌어도(스크롤 등) 조각이 움직이지 않는다", () => {
  const { rerender } = render(seg("a"));
  off = 120;
  rerender(seg("a"));
  expect(animate).not.toHaveBeenCalled();
});

it("고른 것이 바뀌면 예전 것의 지금 자리에서 새 자리로 미끄러진다", () => {
  const { rerender } = render(seg("a"));
  off = 120;
  rerender(seg("a"));
  off = 250; // 고르면서 함께 스크롤됐다
  rerender(seg("b"));
  expect(animate).toHaveBeenCalledTimes(1);
  expect(animate.mock.calls[0]![0][0]).toEqual({ transform: "translate(-100px, 0px) scale(1, 1)" });
});
