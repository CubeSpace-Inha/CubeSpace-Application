import { act, cleanup, render, screen } from "@testing-library/react";
import type { LedPic } from "@cubespace/protocol";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { blankPic, paint } from "../src/renderer/model/picEdit";
import { PicView } from "../src/renderer/parts/PicView";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const off = Array<number>(64).fill(0);
// 첫 장은 첫 칸, 둘째 장은 끝 칸만 켜진 두 장(장마다 100 ms, 반복 없음)
const two = (color: string): LedPic => ({
  loop: false,
  palette: [color],
  frames: [
    { ms: 100, px: [1, ...off.slice(1)] },
    { ms: 100, px: [...off.slice(1), 1] },
  ],
});
const lit = () =>
  [...screen.getByRole("img", { name: "그림" }).children].flatMap((c, i) =>
    (c as HTMLElement).style.background ? [i] : [],
  );
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

it("같은 내용의 새 그림 객체(스냅샷마다 새로 옴)로는 움직임을 처음부터 다시 하지 않고, 내용이 바뀌면 다시 한다", () => {
  const { rerender } = render(<PicView pic={two("#FF0000")} label="그림" />);
  wait(150);
  expect(lit()).toEqual([63]);
  rerender(<PicView pic={two("#FF0000")} label="그림" />);
  wait(40);
  expect(lit()).toEqual([63]);
  rerender(<PicView pic={two("#00FF00")} label="그림" />);
  wait(40);
  expect(lit()).toEqual([0]);
});

it("PicView look · glow: 클래스와 켜진 칸 빛남", () => {
  const { container } = render(<PicView pic={paint(blankPic(), 0, 0, 1)} look="tile" glow={4} label="x" />);
  const root = container.querySelector(".picView")!;
  expect(root.classList.contains("tile")).toBe(true);
  expect((root.children[0] as HTMLElement).style.boxShadow).toContain("4px"); // jsdom이 색 표기를 바꿀 수 있어 크기만 본다
  expect((root.children[1] as HTMLElement).style.boxShadow).toBe("");
});
