import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { LedPic } from "@cubespace/protocol";
import { afterEach, expect, it, vi } from "vitest";
import { LedEditor } from "../src/renderer/parts/LedEditor";
import { addColor, addFrame, blankPic, paint, setFrameMs } from "../src/renderer/model/picEdit";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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

it("saveLabel을 주면 저장 단추가 그 이름이다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} saveLabel="LED 적용" onSave={onSave} />);
  expect(screen.queryByRole("button", { name: "저장" })).toBeNull();
  fireEvent.click(btn("LED 적용"));
  expect(onSave).toHaveBeenCalledTimes(1);
});

it("장 추가 · 색 추가 단추가 한도에서 잠긴다", () => {
  let p = blankPic();
  for (let i = 0; i < 15; i++) p = addFrame(p);
  for (let i = 0; i < 14; i++) p = addColor(p, "#123456");
  render(<LedEditor initial={p} onSave={() => {}} />);
  expect(btn("빈 장 추가").disabled).toBe(true);
  expect(btn("색 추가").disabled).toBe(true);
});

it("한도 전에는 추가 단추가 열려 있다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(btn("빈 장 추가").disabled).toBe(false);
  expect(btn("색 추가").disabled).toBe(false);
});

it("'기본으로 되돌리기'는 onReset을 부른다", () => {
  const onReset = vi.fn();
  render(<LedEditor initial={paint(blankPic(), 0, 0, 1)} onSave={() => {}} onReset={onReset} />);
  fireEvent.click(screen.getByRole("button", { name: "기본으로 되돌리기" }));
  expect(onReset).toHaveBeenCalledTimes(1);
});

it("그림이 없던 항목에서 칠한 뒤 '기본으로 되돌리기'를 누르면 칠한 것을 지운다(initial은 그대로 null)", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} onReset={() => {}} />);
  fireEvent.click(btn("1행 1열"));
  fireEvent.click(btn("기본으로 되돌리기"));
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames[0].px.every((v) => v === 0)).toBe(true);
});

it("initial이 바뀌면 편집기도 새 그림으로 바뀐다", () => {
  const onSave = vi.fn();
  const a = paint(blankPic(), 0, 0, 1);
  const b = paint(blankPic(), 0, 5, 1);
  const { rerender } = render(<LedEditor initial={a} onSave={onSave} />);
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames[0].px[0]).toBe(1);
  rerender(<LedEditor initial={b} onSave={onSave} />);
  fireEvent.click(btn("저장"));
  const px = (onSave.mock.calls[1][0] as LedPic).frames[0].px;
  expect(px[5]).toBe(1);
  expect(px[0]).toBe(0);
});

it("렌더 사이에 이어진 두 번 칠하기가 둘 다 남는다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} />);
  act(() => {
    btn("1행 1열").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    btn("1행 2열").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  });
  fireEvent.click(btn("저장"));
  const px = (onSave.mock.calls[0][0] as LedPic).frames[0].px;
  expect(px[0]).toBe(1);
  expect(px[1]).toBe(1);
});

it("'이미지 넣기'는 키보드로 닿는 단추다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  const b = btn("이미지 넣기");
  b.focus();
  expect(document.activeElement).toBe(b);
});

it("'큐브에서는 더 어둡게 보여요' 안내가 보인다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.getByText("큐브에서는 더 어둡게 보여요")).toBeTruthy();
});

it("내용이 같은 새 initial 객체로는 칠하던 것이 지워지지 않고, 내용이 다르면 새로 시작한다", () => {
  const onSave = vi.fn();
  const { rerender } = render(<LedEditor initial={paint(blankPic(), 0, 5, 1)} onSave={onSave} />);
  fireEvent.click(btn("1행 1열"));
  rerender(<LedEditor initial={paint(blankPic(), 0, 5, 1)} onSave={onSave} />);
  fireEvent.click(btn("저장"));
  const px = (onSave.mock.calls[0][0] as LedPic).frames[0].px;
  expect(px[0]).toBe(1);
  expect(px[5]).toBe(1);
  rerender(<LedEditor initial={paint(blankPic(), 0, 7, 1)} onSave={onSave} />);
  fireEvent.click(btn("저장"));
  const px2 = (onSave.mock.calls[1][0] as LedPic).frames[0].px;
  expect(px2[0]).toBe(0);
  expect(px2[7]).toBe(1);
});

it("그림이 없고 안 칠했으면 '기본으로 되돌리기'가 없고, 칠하면 나온다", () => {
  render(<LedEditor initial={null} onSave={() => {}} onReset={() => {}} />);
  expect(screen.queryByRole("button", { name: "기본으로 되돌리기" })).toBeNull();
  fireEvent.click(btn("1행 1열"));
  expect(btn("기본으로 되돌리기")).toBeTruthy();
});

it("칠하면 '저장하지 않은 변경이 있어요', 같은 내용으로 되돌리면 사라진다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.queryByText("저장하지 않은 변경이 있어요")).toBeNull();
  fireEvent.click(btn("1행 1열"));
  expect(screen.getByText("저장하지 않은 변경이 있어요")).toBeTruthy();
  fireEvent.click(btn("지우개"));
  fireEvent.click(btn("1행 1열"));
  expect(screen.queryByText("저장하지 않은 변경이 있어요")).toBeNull();
});

it("장 시간 단추는 100ms씩, 초로 보인다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={setFrameMs(blankPic(), 0, 400)} onSave={onSave} />);
  expect(screen.getByText("0.4초")).toBeTruthy();
  fireEvent.click(btn("장 시간 늘리기"));
  expect(screen.getByText("0.5초")).toBeTruthy();
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames[0].ms).toBe(500);
});

it("'이 장을 뒤로 옮기기'로 장 순서가 바뀌고 옮긴 장을 계속 고른다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={paint(addFrame(blankPic()), 0, 0, 1)} onSave={onSave} />);
  fireEvent.click(btn("1장, 0.1초"));
  expect(btn("이 장을 앞으로 옮기기").disabled).toBe(true);
  fireEvent.click(btn("이 장을 뒤로 옮기기"));
  expect(btn("2장, 0.1초").getAttribute("aria-pressed")).toBe("true");
  expect(btn("이 장을 뒤로 옮기기").disabled).toBe(true);
  fireEvent.click(btn("저장"));
  const p = onSave.mock.calls[0][0] as LedPic;
  expect(p.frames[1].px[0]).toBe(1);
  expect(p.frames[0].px[0]).toBe(0);
});

it("고른 색 줄: 색 값이 보이고 한 색이면 '이 색 빼기'가 잠긴다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.getByText("#FFFFFF")).toBeTruthy();
  expect(btn("이 색 빼기").disabled).toBe(true);
  expect(screen.getByLabelText("고른 색 바꾸기")).toBeTruthy();
});

const twoFrames = () => paint(paint(addFrame(blankPic()), 0, 0, 1), 1, 1, 1); // 1장 1행1열, 2장 1행2열, 100ms씩

it("앞 장 흐리게: 2장에서 1장의 칸이 흐리게 보이고 저장 그림에는 없다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={twoFrames()} onSave={onSave} />);
  fireEvent.click(btn("2장, 0.1초"));
  expect(btn("1행 1열").hasAttribute("data-ghost")).toBe(false);
  fireEvent.click(btn("앞 장 흐리게"));
  expect(btn("1행 1열").hasAttribute("data-ghost")).toBe(true);
  expect(screen.getByText("흐린 칸은 1장 ·", { exact: false })).toBeTruthy();
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames[1].px[0]).toBe(0);
  fireEvent.click(btn("1행 1열")); // 두 장 모두 켜진 칸은 지금 장 색으로, 흐리지 않게
  expect(btn("1행 1열").hasAttribute("data-ghost")).toBe(false);
});

it("앞 장 흐리게: 1장에서는 반복이면 마지막 장, 반복이 꺼지면 없음", () => {
  const { rerender } = render(<LedEditor initial={twoFrames()} onion onSave={() => {}} />);
  expect(btn("1행 2열").hasAttribute("data-ghost")).toBe(true);
  rerender(<LedEditor initial={{ ...twoFrames(), loop: false }} onion onSave={() => {}} />);
  expect(btn("1행 2열").hasAttribute("data-ghost")).toBe(false);
});

it("onion prop을 주면 누를 때 onOnionChange를 부른다", () => {
  const onOnionChange = vi.fn();
  render(<LedEditor initial={twoFrames()} onion={false} onOnionChange={onOnionChange} onSave={() => {}} />);
  fireEvent.click(btn("앞 장 흐리게"));
  expect(onOnionChange).toHaveBeenCalledWith(true);
});

it("재생: 장 시간대로 판이 넘어가고, 재생 중 칠하기는 막힌다", async () => {
  vi.useFakeTimers();
  const onSave = vi.fn();
  render(<LedEditor initial={twoFrames()} onSave={onSave} />);
  fireEvent.click(btn("재생"));
  await act(() => vi.advanceTimersByTimeAsync(150));
  expect(screen.getByText("재생 중 · 2 / 2장", { exact: false })).toBeTruthy();
  fireEvent.mouseDown(btn("1행 5열"));
  fireEvent.click(btn("멈춤"));
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames.every((f) => f.px[4] === 0)).toBe(true);
  vi.useRealTimers();
});

it("재생 중 장을 빼면 재생이 멈춘다", async () => {
  vi.useFakeTimers();
  render(<LedEditor initial={twoFrames()} onSave={() => {}} />);
  fireEvent.click(btn("재생"));
  await act(() => vi.advanceTimersByTimeAsync(150));
  fireEvent.click(btn("이 장 빼기"));
  expect(btn("재생").getAttribute("aria-pressed")).toBe("false");
  expect(btn("재생").disabled).toBe(true); // 1장만 남음
  vi.useRealTimers();
});

it("반복이 꺼진 그림은 끝까지 재생하면 멈추고 마지막 장을 고른다", async () => {
  vi.useFakeTimers();
  render(<LedEditor initial={{ ...twoFrames(), loop: false }} onSave={() => {}} />);
  fireEvent.click(btn("재생"));
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(btn("재생").getAttribute("aria-pressed")).toBe("false");
  expect(btn("2장, 0.1초").getAttribute("aria-pressed")).toBe("true");
  vi.useRealTimers();
});

it("1장짜리 그림은 재생 단추가 잠긴다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(btn("재생").disabled).toBe(true);
});
