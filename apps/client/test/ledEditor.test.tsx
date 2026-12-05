import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { LedPic } from "@cubespace/protocol";
import { afterEach, expect, it, vi } from "vitest";
import { LedEditor } from "../src/renderer/parts/LedEditor";
import { addColor, addFrame, blankPic } from "../src/renderer/model/picEdit";

afterEach(cleanup);

const btn = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

it("칸 '1행 1열'을 누르면 칠해지고, 저장하면 onSave에 그 그림", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} />);
  fireEvent.click(screen.getByRole("button", { name: "1행 1열" }));
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
  const saved = onSave.mock.calls[0][0] as LedPic;
  expect(saved.frames[0].px[0]).toBe(1);
  expect(saved.frames[0].px.filter((v) => v).length).toBe(1);
});

it("장 추가 · 색 추가 단추가 한도에서 잠긴다", () => {
  let p = blankPic();
  for (let i = 0; i < 15; i++) p = addFrame(p);
  for (let i = 0; i < 14; i++) p = addColor(p, "#123456");
  render(<LedEditor initial={p} onSave={() => {}} />);
  expect(btn("장 추가").disabled).toBe(true);
  expect(btn("색 추가").disabled).toBe(true);
});

it("한도 전에는 추가 단추가 열려 있다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(btn("장 추가").disabled).toBe(false);
  expect(btn("색 추가").disabled).toBe(false);
});

it("'기본으로 되돌리기'는 onReset을 부른다", () => {
  const onReset = vi.fn();
  render(<LedEditor initial={null} onSave={() => {}} onReset={onReset} />);
  fireEvent.click(screen.getByRole("button", { name: "기본으로 되돌리기" }));
  expect(onReset).toHaveBeenCalledTimes(1);
});

it("'큐브에서는 더 어둡게 보여요' 안내가 보인다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.getByText("큐브에서는 더 어둡게 보여요")).toBeTruthy();
});
