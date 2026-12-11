import { pickWhite } from "./pickWhite";
import { within, act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { LedPic } from "@cubespace/protocol";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readImageFrames } from "../src/renderer/parts/readImage";
import { LedEditor, DEFAULT_MEMO } from "../src/renderer/parts/LedEditor";
import { addColor, addFrame, blankPic, paint, setFrameMs } from "../src/renderer/model/picEdit";
import { IMAGE_LIMIT_NOTE } from "../src/renderer/model/imageToPic";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

vi.mock("../src/renderer/parts/readImage", () => ({ readImageFrames: vi.fn() }));

const px = ([r, g, b]: readonly number[], ms: number) => ({
  rgba: new Uint8ClampedArray(Array.from({ length: 64 }, () => [r, g, b, 255]).flat()),
  width: 8,
  height: 8,
  ms,
});
const RED = [255, 0, 0] as const;
const BLUE = [0, 0, 255] as const;
// 이름 길이가 길수록 일찍 풀려, 읽기 끝나는 순서와 이름 순서가 어긋나게 한다
const fakeRead = async (file: File) => {
  await new Promise((r) => setTimeout(r, Math.max(0, 40 - file.name.length * 3)));
  if (file.name.includes("bad")) throw new Error("bad");
  if (file.name.includes("anim")) return [px(RED, 70), px(BLUE, 80)];
  return [px(file.name.includes("blue") ? BLUE : RED, 0)];
};
beforeEach(() => {
  vi.mocked(readImageFrames).mockClear();
  vi.mocked(readImageFrames).mockImplementation(fakeRead);
});
const file = (name: string, type = "image/png") => new File(["x"], name, { type });
const pick = (files: File[]) => {
  fireEvent.click(btn("이미지 넣기"));
  fireEvent.change(screen.getByTestId("led-file"), { target: { files } });
};
const confirmImport = async () => {
  await screen.findByLabelText("담을 위치");
  fireEvent.click(btn("넣기"));
};

const btn = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

it("칸 '1행 1열'을 누르면 칠해지고, 저장하면 onSave에 그 그림", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} />);
  pickWhite();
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
  for (let i = 0; i < 14; i++) p = addColor(p, "#" + (i + 1).toString(16).padStart(6, "0"));
  for (let i = 0; i < 15; i++) p = paint(p, 0, i, i + 1);
  render(<LedEditor initial={p} onSave={() => {}} />);
  expect(btn("빈 장 추가").disabled).toBe(true);
  fireEvent.click(btn("칠할 색 고르기"));
  fireEvent.click(btn("#FFFFFF"));
  fireEvent.click(btn("선택"));
  expect(btn("칠할 색 고르기").disabled).toBe(true);
  expect(btn("기존 색 교체").disabled).toBe(false);
});

it("한도 전에는 추가 단추가 열려 있다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(btn("빈 장 추가").disabled).toBe(false);
  expect(btn("칠할 색 고르기").disabled).toBe(false);
});

it("기본 복원은 되돌릴 수 있고 저장할 때 onReset을 부른다", () => {
  const onReset = vi.fn();
  render(<LedEditor initial={paint(blankPic(), 0, 0, 1)} onSave={() => {}} onReset={onReset} />);
  fireEvent.click(screen.getByRole("button", { name: "기본으로" }));
  expect(onReset).not.toHaveBeenCalled();
  fireEvent.click(btn("되돌리기"));
  expect(btn("1행 1열").style.background).toBeTruthy();
  fireEvent.click(btn("다시 하기"));
  fireEvent.click(btn("저장"));
  expect(onReset).toHaveBeenCalledTimes(1);
});

it("그림이 없던 항목에서 칠한 뒤 '기본으로'를 누르면 칠한 것을 지운다(initial은 그대로 null)", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} onReset={() => {}} />);
  pickWhite();
  fireEvent.click(btn("1행 1열"));
  fireEvent.click(btn("기본으로"));
  expect(screen.queryByText("저장 안 함")).toBeNull();
  expect(btn("1행 1열").style.background).toBe("");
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
  pickWhite();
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
  fireEvent.click(b);
  expect(document.activeElement).toBe(btn("닫기"));
  fireEvent.keyDown(btn("닫기"), { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(btn("취소"));
  fireEvent.keyDown(btn("취소"), { key: "Escape" });
  expect(document.activeElement).toBe(b);
});

it("'큐브에서는 더 어둡게 보여요' 안내가 보인다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.getByText("큐브에서는 더 어둡게 보여요")).toBeTruthy();
});

it("내용이 같은 새 initial 객체로는 칠하던 것이 지워지지 않고, 내용이 다르면 새로 시작한다", () => {
  const onSave = vi.fn();
  const { rerender } = render(<LedEditor initial={paint(blankPic(), 0, 5, 1)} onSave={onSave} />);
  pickWhite();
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

it("그림이 없고 안 칠했으면 '기본으로'가 없고, 칠하면 나온다", () => {
  render(<LedEditor initial={null} onSave={() => {}} onReset={() => {}} />);
  expect(screen.queryByRole("button", { name: "기본으로" })).toBeNull();
  pickWhite();
  fireEvent.click(btn("1행 1열"));
  expect(btn("기본으로")).toBeTruthy();
});

it("칠하면 '저장 안 함', 같은 내용으로 되돌리면 사라진다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.queryByText("저장 안 함")).toBeNull();
  pickWhite();
  fireEvent.click(btn("1행 1열"));
  expect(screen.getByText("저장 안 함")).toBeTruthy();
  fireEvent.click(btn("지우개"));
  fireEvent.click(btn("1행 1열"));
  expect(screen.queryByText("저장 안 함")).toBeNull();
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

it("고른 색이 없으면 삭제 단추 공간을 색 선택 안내에 쓴다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.queryByText("고른 색")).toBeNull();
  expect(screen.getByText("색을 선택하세요")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "이 색 빼기" })).toBeNull();
  expect(screen.getByLabelText("칠할 색 고르기")).toBeTruthy();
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
  pickWhite();
  fireEvent.click(btn("1행 1열")); // 두 장 모두 켜진 칸은 지금 장 색으로, 흐리지 않게
  expect(btn("1행 1열").hasAttribute("data-ghost")).toBe(false);
});

it("앞 장 흐리게: 1장에서는 반복이면 마지막 장, 반복이 꺼지면 없음", () => {
  const { rerender } = render(
    <LedEditor initial={twoFrames()} memo={{ ...DEFAULT_MEMO, onion: true }} onSave={() => {}} />,
  );
  expect(btn("1행 2열").hasAttribute("data-ghost")).toBe(true);
  rerender(
    <LedEditor initial={{ ...twoFrames(), loop: false }} memo={{ ...DEFAULT_MEMO, onion: true }} onSave={() => {}} />,
  );
  expect(btn("1행 2열").hasAttribute("data-ghost")).toBe(false);
});

it("앞 장 흐리게: 흐리게 그릴 칸이 하나도 없으면 '흐린 칸은' 안내가 없다", () => {
  const same = paint(addFrame(paint(blankPic(), 0, 0, 1)), 1, 0, 1); // 두 장 모두 1행1열만 켜짐
  render(<LedEditor initial={same} memo={{ ...DEFAULT_MEMO, onion: true }} onSave={() => {}} />);
  expect(screen.queryByText("흐린 칸은", { exact: false })).toBeNull();
  expect(document.querySelector("[data-ghost]")).toBeNull();
  expect(screen.getByText("큐브에서는 더 어둡게 보여요")).toBeTruthy();
});

it("memo를 주면 앞 장 흐리게를 누를 때 onMemo를 부른다", () => {
  const onOnionChange = vi.fn();
  render(<LedEditor initial={twoFrames()} memo={DEFAULT_MEMO} onMemo={onOnionChange} onSave={() => {}} />);
  fireEvent.click(btn("앞 장 흐리게"));
  expect(onOnionChange).toHaveBeenCalledWith({ ...DEFAULT_MEMO, onion: true });
});

it("재생: 장 시간대로 판이 넘어가고, 재생 중 칠하기는 막힌다", async () => {
  vi.useFakeTimers();
  const onSave = vi.fn();
  render(<LedEditor initial={twoFrames()} onSave={onSave} />);
  pickWhite();
  fireEvent.click(btn("재생"));
  await act(() => vi.advanceTimersByTimeAsync(150));
  expect(screen.getByText("재생 중 · 2 / 2장", { exact: false })).toBeTruthy();
  // 재생 중 보이는 장 표시는 재생 장에, 누른 표시는 편집하던 장에 남는다
  expect(btn("2장, 0.1초").hasAttribute("data-shown")).toBe(true);
  expect(btn("1장, 0.1초").hasAttribute("data-shown")).toBe(false);
  expect(btn("1장, 0.1초").getAttribute("aria-pressed")).toBe("true");
  expect(btn("2장, 0.1초").getAttribute("aria-pressed")).toBe("false");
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

it("여러 이미지는 파일 이름 순서(숫자는 크기대로)로 장이 된다", async () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} />);
  pick([file("10-blue.png"), file("2-red.png")]);
  await confirmImport();
  expect(await screen.findByText("이미지 2장으로 그림을 바꿨어요.")).toBeTruthy();
  fireEvent.click(btn("저장"));
  const p = onSave.mock.calls[0][0] as LedPic;
  expect(p.palette[p.frames[0].px[0] - 1]).toBe("#FF0000");
  expect(p.palette[p.frames[1].px[0] - 1]).toBe("#0000FF");
});

it("그림이 있으면 지우고 이미지 장만 남기고, GIF의 장은 그 파일 자리에 붙는다", async () => {
  const onSave = vi.fn();
  render(<LedEditor initial={paint(blankPic(), 0, 63, 1)} onSave={onSave} />);
  pick([file("2-anim.gif", "image/gif"), file("1-red.png")]);
  await confirmImport();
  expect(await screen.findByText("이미지 3장으로 그림을 바꿨어요.")).toBeTruthy();
  expect(btn("1장, 0.1초").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(btn("저장"));
  const p = onSave.mock.calls[0][0] as LedPic;
  expect(p.frames.map((f) => f.ms)).toEqual([100, 70, 80]);
  expect(p.palette[p.frames[0].px[0] - 1]).toBe("#FF0000");
  expect(p.palette).not.toContain("#FFFFFF");
});

it("못 읽은 파일은 세어 알리고, 하나도 못 읽으면 실패 문구", async () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  pick([file("bad.png"), file("red.png")]);
  await confirmImport();
  expect(await screen.findByText("이미지 1장으로 그림을 바꿨어요. 1장은 읽지 못했어요.")).toBeTruthy();
  pick([file("bad.png")]);
  expect((await screen.findByRole("alert")).textContent).toBe("이미지를 읽지 못했어요");
  fireEvent.click(btn("닫기"));
  expect(btn("1장, 0.1초")).toBeTruthy(); // 앞에 넣은 한 장 그대로, 늘지 않음
  expect(screen.queryByRole("button", { name: /^2장/ })).toBeNull();
});

it("이미지가 아닌 파일을 끌어 놓으면 넣을 수 있는 형식만 알리고 그림은 바뀌지 않는다", async () => {
  const onSave = vi.fn();
  const { container } = render(<LedEditor initial={null} onSave={onSave} />);
  fireEvent.drop(container.firstElementChild!, {
    dataTransfer: { types: ["Files"], files: [file("memo.txt", "text/plain")] },
  });
  await act(() => Promise.resolve());
  expect(readImageFrames).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toBe(IMAGE_LIMIT_NOTE);
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames).toHaveLength(1);
});

it("이미지 파일을 끌어 놓으면 고른 것과 같이 들어간다", async () => {
  const { container } = render(<LedEditor initial={null} onSave={() => {}} />);
  fireEvent.drop(container.firstElementChild!, { dataTransfer: { types: ["Files"], files: [file("red.png")] } });
  await confirmImport();
  expect(await screen.findByText("이미지 1장으로 그림을 바꿨어요.")).toBeTruthy();
});

it("파일을 끄는 동안만 덮개가 보이고, 파일이 아닌 끌기에는 안 뜬다", () => {
  const { container } = render(<LedEditor initial={null} onSave={() => {}} />);
  const root = container.firstElementChild!;
  fireEvent.dragEnter(root, { dataTransfer: { types: ["text/plain"] } });
  expect(screen.queryByText("놓으면 이미지가 파일 이름 순서대로 장이 돼요")).toBeNull();
  fireEvent.dragEnter(root, { dataTransfer: { types: ["Files"] } });
  expect(screen.getByText("놓으면 이미지가 파일 이름 순서대로 장이 돼요")).toBeTruthy();
  fireEvent.dragLeave(root, { dataTransfer: { types: ["Files"] } });
  expect(screen.queryByText("놓으면 이미지가 파일 이름 순서대로 장이 돼요")).toBeNull();
});

it("썸네일 위에 파일을 놓아도 장이 옮겨지지 않는다", async () => {
  const onSave = vi.fn();
  render(<LedEditor initial={addFrame(paint(blankPic(), 0, 0, 1))} onSave={onSave} />);
  fireEvent.dragStart(btn("1장, 0.1초")); // 끝나지 않은 끌기가 남아 있어도
  fireEvent.drop(btn("2장, 0.1초"), { dataTransfer: { types: ["Files"], files: [file("memo.txt", "text/plain")] } });
  await act(() => Promise.resolve());
  expect(readImageFrames).not.toHaveBeenCalled();
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames[0].px[0]).toBe(1);
});

it("읽는 동안 initial이 바뀌면 읽은 결과를 버린다", async () => {
  let release: (f: ReturnType<typeof px>[]) => void = () => {};
  vi.mocked(readImageFrames).mockImplementation(() => new Promise((r) => (release = r)));
  const onSave = vi.fn();
  const next = paint(blankPic(), 0, 5, 1);
  const { rerender } = render(<LedEditor initial={null} onSave={onSave} />);
  pick([file("red.png")]);
  rerender(<LedEditor initial={next} onSave={onSave} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => release([px(RED, 0)]));
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(btn("저장"));
  expect(onSave.mock.calls[0][0]).toEqual(next);
});

it("GIF가 먼저 오는 파일 순서에서도 GIF의 장은 그 파일 자리에 붙는다", async () => {
  const onSave = vi.fn();
  render(<LedEditor initial={paint(blankPic(), 0, 63, 1)} onSave={onSave} />);
  pick([file("3-blue.png"), file("1-anim.gif", "image/gif"), file("2-red.png")]);
  await confirmImport();
  expect(await screen.findByText("이미지 4장으로 그림을 바꿨어요.")).toBeTruthy();
  fireEvent.click(btn("저장"));
  const p = onSave.mock.calls[0][0] as LedPic;
  expect(p.frames.map((f) => f.ms)).toEqual([70, 80, 100, 100]);
  expect(p.frames.map((f) => p.palette[f.px[0] - 1])).toEqual(["#FF0000", "#0000FF", "#FF0000", "#0000FF"]);
});

it("재생 중 장을 옮기면 재생이 멈춘다", async () => {
  vi.useFakeTimers();
  render(<LedEditor initial={twoFrames()} onSave={() => {}} />);
  fireEvent.click(btn("재생"));
  await act(() => vi.advanceTimersByTimeAsync(150));
  fireEvent.click(btn("이 장을 뒤로 옮기기"));
  expect(btn("재생").getAttribute("aria-pressed")).toBe("false");
  vi.useRealTimers();
});

it("모두 못 읽으면 앞의 성공 줄은 사라지고, 편집하면 알림도 사라진다", async () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  pick([file("red.png")]);
  await confirmImport();
  expect(await screen.findByText("이미지 1장으로 그림을 바꿨어요.")).toBeTruthy();
  pick([file("bad.png")]);
  expect((await screen.findByRole("alert")).textContent).toBe("이미지를 읽지 못했어요");
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(btn("취소"));
  pickWhite();
  fireEvent.click(btn("1행 1열"));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("읽지 못했다는 알림은 다른 그림으로 새로 시작하면 사라진다", async () => {
  const { rerender } = render(<LedEditor initial={null} onSave={() => {}} />);
  pick([file("bad.png")]);
  await screen.findByRole("alert");
  rerender(<LedEditor initial={paint(blankPic(), 0, 5, 1)} onSave={() => {}} />);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("빈 그림에서 2번 색을 고른 채 단색 이미지를 넣어도 편집기가 멀쩡하다", async () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} />);
  fireEvent.click(btn("칠할 색 고르기"));
  fireEvent.click(btn("#FF3B30"));
  fireEvent.click(btn("선택"));
  pick([file("red.png")]);
  await confirmImport();
  await screen.findByText("이미지 1장으로 그림을 바꿨어요.");
  expect(within(screen.getByRole("group", { name: "고른 색" })).getByText(/^#[0-9A-F]{6}$/)).toBeTruthy();
  fireEvent.click(btn("저장"));
  expect(onSave).toHaveBeenCalledTimes(1);
});

it("색 추가를 두 번 누르면 서로 다른 색이 붙는다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} />);
  fireEvent.click(btn("칠할 색 고르기"));
  fireEvent.click(btn("#FF3B30"));
  fireEvent.click(btn("선택"));
  fireEvent.click(btn("칠할 색 고르기"));
  fireEvent.click(btn("#FF9500"));
  fireEvent.click(btn("선택"));
  fireEvent.click(btn("저장"));
  expect(screen.getByRole("button", { name: "색 #FF9500" })).toBeTruthy();
  expect((onSave.mock.calls[0][0] as LedPic).palette).toEqual(["#FFFFFF"]);
});

it("재생 · 앞 장 흐리게 · 지우개 · 기존 색 교체는 아이콘을 품고, 색 값은 code가 아니다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  const play = btn("재생").querySelector("svg");
  expect(play?.getAttribute("width")).toBe("22");
  expect(play?.querySelector("polygon")?.getAttribute("stroke-linejoin")).toBe("round");
  for (const n of ["재생", "앞 장 흐리게", "지우개", "기존 색 교체"])
    expect(btn(n).querySelector("svg[aria-hidden='true']")).toBeTruthy();
  pickWhite();
  expect(screen.getByText("#FFFFFF").tagName).not.toBe("CODE");
  expect(btn("앞 장 흐리게").getAttribute("title")).toBe(
    "앞 장을 흐리게 겹쳐 보여요. 반복이 켜져 있으면 1장에서는 마지막 장을 보여요.",
  );
});

it("썸네일 아래에 번호가 보이고 이름은 그대로다", () => {
  render(<LedEditor initial={addFrame(blankPic())} onSave={() => {}} />);
  expect(btn("2장, 0.1초").textContent).toContain("2");
  expect(btn("빈 장 추가").textContent).toContain("빈 장");
  expect(btn("이미지 넣기").textContent).toContain("이미지");
});

it("장을 끄는 동안 끄는 장과 놓을 자리가 표시되고, 놓으면 사라진다", () => {
  render(<LedEditor initial={addFrame(addFrame(blankPic()))} onSave={() => {}} />);
  const dt = { types: ["text/plain"], setData: () => {}, getData: () => "" };
  fireEvent.dragStart(btn("1장, 0.1초"), { dataTransfer: dt });
  fireEvent.dragOver(btn("3장, 0.1초"), { dataTransfer: dt });
  expect(btn("1장, 0.1초").hasAttribute("data-dragging")).toBe(true);
  expect(btn("3장, 0.1초").hasAttribute("data-over")).toBe(true);
  fireEvent.drop(btn("3장, 0.1초"), { dataTransfer: dt });
  expect(document.querySelector("[data-dragging],[data-over]")).toBeNull();
});

it("옮기기 · 복제 · 빼기 단추는 아이콘과 title을 갖고 이름은 그대로다", () => {
  render(<LedEditor initial={addFrame(blankPic())} onSave={() => {}} />);
  const titles: Record<string, string> = {
    "이 장을 앞으로 옮기기": "앞으로 옮기기",
    "이 장을 뒤로 옮기기": "뒤로 옮기기",
    "이 장 복제": "복제",
    "이 장 빼기": "빼기",
  };
  for (const [name, title] of Object.entries(titles)) {
    expect(btn(name).getAttribute("title")).toBe(title);
    expect(btn(name).querySelector("svg[aria-hidden='true']")).toBeTruthy();
  }
});

it("판은 한 번만 탭으로 진입하고 방향키로 경계 안에서 이동한다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  const cells = within(screen.getByRole("group", { name: "8 × 8 칠하는 판" })).getAllByRole("button");
  expect(cells.filter((c) => c.tabIndex === 0)).toHaveLength(1);
  cells[0].focus();
  for (const key of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"])
    fireEvent.keyDown(document.activeElement!, { key });
  expect(document.activeElement).toBe(cells[9]);
  expect(cells[9].tabIndex).toBe(0);
});

it("편집판은 배율 조작 없이 바로 칠할 수 있다", () => {
  render(<LedEditor initial={null} layout="screen" onSave={() => {}} />);
  expect(screen.queryByRole("group", { name: "편집판 배율" })).toBeNull();
  pickWhite();
  fireEvent.click(btn("1행 1열"));
  expect(screen.getByText("저장 안 함")).toBeTruthy();
});
