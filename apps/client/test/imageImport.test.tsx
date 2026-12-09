import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { ImageImport } from "../src/renderer/parts/ImageImport";
import { DEFAULT_PREFS, insertConverted } from "../src/renderer/model/imageToPic";
import { blankPic, paint } from "../src/renderer/model/picEdit";
import { readImageFrames } from "../src/renderer/parts/readImage";
vi.mock("../src/renderer/parts/readImage", () => ({ readImageFrames: vi.fn() }));
afterEach(cleanup);
const file = new File(["x"], "red.png", { type: "image/png" });
const frame = { width: 1, height: 1, rgba: new Uint8ClampedArray([255, 0, 0, 255]), ms: 100 };
const btn = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const slider = (name: string) => screen.getByRole<HTMLInputElement>("slider", { name });
function setup(base = blankPic(), files: File[] = [], after = 0) {
  const insert = vi.fn(),
    close = vi.fn();
  function Host() {
    const [prefs, set] = useState(DEFAULT_PREFS);
    return (
      <ImageImport
        after={after}
        base={base}
        files={files}
        prefs={prefs}
        onPrefs={set}
        onInsert={insert}
        onClose={close}
      />
    );
  }
  render(<Host />);
  return { insert, close };
}
it("빈 창에서 파일을 고르고 위치 · 막대 · 격자를 조절해 넣는다", async () => {
  vi.mocked(readImageFrames).mockResolvedValue([frame]);
  const { insert } = setup();
  expect(btn("넣기").disabled).toBe(true);
  expect(btn("처음대로").disabled).toBe(true);
  expect(slider("밝기").disabled).toBe(true);
  fireEvent.change(screen.getByTestId("led-file"), { target: { files: [file] } });
  const pos = await screen.findByLabelText("담을 위치");
  expect(screen.getByText("1색")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("switch", { name: "지금 색만" }).disabled).toBe(true);
  fireEvent.keyDown(pos, { key: "ArrowRight" });
  expect(pos.querySelector("canvas")?.style.transform).toContain("translate(2px,0px)");
  fireEvent.click(btn("격자"));
  expect(btn("격자").getAttribute("aria-pressed")).toBe("true");
  fireEvent.doubleClick(pos);
  expect(pos.querySelector("canvas")?.style.transform).toContain("translate(0px,0px)");
  fireEvent.change(slider("밝기"), { target: { value: "10" } });
  expect(screen.getByText("+10")).toBeTruthy();
  fireEvent.click(btn("처음대로"));
  expect(screen.getByText("자동")).toBeTruthy();
  fireEvent.click(btn("넣기"));
  expect(insert.mock.calls[0][0].c.palette).toEqual(["#FF0000"]);
});
it("취소 · 닫기 · Esc로는 넣지 않는다", () => {
  const { close, insert } = setup();
  fireEvent.click(btn("취소"));
  fireEvent.click(btn("닫기"));
  fireEvent.keyDown(btn("닫기"), { key: "Escape" });
  expect(close).toHaveBeenCalledTimes(3);
  expect(insert).not.toHaveBeenCalled();
});
it("지금 색만 켜면 막대가 잠기고 미리보기와 끼운 장의 색이 같다", async () => {
  vi.mocked(readImageFrames).mockResolvedValue([frame]);
  const base = paint(blankPic(), 0, 0, 1);
  const { insert } = setup(base, [file]);
  await screen.findByLabelText("담을 위치");
  fireEvent.click(screen.getByRole("switch", { name: "지금 색만" }));
  expect(slider("색 수").disabled).toBe(true);
  const cells = Array.from(
    screen.getByRole("img", { name: "8 × 8 결과" }).children,
    (el) => (el as HTMLElement).style.background,
  );
  fireEvent.click(btn("넣기"));
  const { c, ms, cut } = insert.mock.calls[0][0];
  const { pic } = insertConverted(base, 0, c, ms, cut);
  const style = document.createElement("i").style;
  expect(cells).toEqual(
    pic.frames[1].px.map((i) => {
      style.background = pic.palette[i - 1];
      return style.background;
    }),
  );
});
const blue = { ...frame, rgba: new Uint8ClampedArray([0, 0, 255, 255]), ms: 300 };
it("서랍에서 한 장만 고치고 모든 장으로 돌아가거나 처음대로 돌린다", async () => {
  vi.mocked(readImageFrames).mockResolvedValue([frame, blue]);
  setup(blankPic(), [file]);
  await screen.findByLabelText("담을 위치");
  const drawer = btn("장 목록");
  expect(drawer.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(drawer);
  expect(drawer.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(btn("2장"));
  expect(slider("색 수").disabled).toBe(true);
  fireEvent.change(slider("밝기"), { target: { value: "-25" } });
  expect(btn("2장").getAttribute("data-edited")).toBe("true");
  fireEvent.click(btn("모든 장"));
  expect(slider("밝기").value).toBe("0");
  fireEvent.click(btn("2장"));
  expect(slider("밝기").value).toBe("-25");
  fireEvent.click(btn("처음대로"));
  expect(slider("밝기").value).toBe("0");
  expect(btn("2장").hasAttribute("data-edited")).toBe(false);
});
it.each([false, true])("장 시간대로 재생하고 움직임 줄이기를 따른다 (%s)", async (reduced) => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: reduced, addEventListener: () => {}, removeEventListener: () => {} }));
  try {
    vi.mocked(readImageFrames).mockResolvedValue([frame, blue]);
    setup(blankPic(), [file]);
    await act(async () => {});
    const pixel = screen.getByRole("img", { name: "8 × 8 결과" }).firstElementChild as HTMLElement;
    expect(pixel.style.background).toBe("rgb(255, 0, 0)");
    await act(() => vi.advanceTimersByTimeAsync(120));
    expect(pixel.style.background).toBe(reduced ? "rgb(255, 0, 0)" : "rgb(0, 0, 255)");
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(pixel.style.background).toBe("rgb(255, 0, 0)");
  } finally {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
it("한 장이면 장 목록이 없다", async () => {
  vi.mocked(readImageFrames).mockResolvedValue([frame]);
  setup(blankPic(), [file]);
  await screen.findByLabelText("담을 위치");
  expect(screen.queryByRole("button", { name: "장 목록" })).toBeNull();
});
it("끼울 때 정지 이미지 미리보기는 선택한 장의 시간을 쓴다", async () => {
  vi.useFakeTimers();
  try {
    const p = paint(blankPic(), 0, 0, 1);
    p.frames.push({ ...p.frames[0], ms: 400 });
    vi.mocked(readImageFrames).mockResolvedValue([{ ...frame, ms: 0 }, blue]);
    setup(p, [file], 1);
    await act(async () => {});
    await act(() => vi.advanceTimersByTimeAsync(150));
    const pixel = screen.getByRole("img", { name: "8 × 8 결과" }).firstElementChild as HTMLElement;
    expect(pixel.style.background).toBe("rgb(255, 0, 0)");
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});
// #53 도안: 칸마다 한 색인 그림은 칸 그대로 읽고 조절은 잠근다, 도안 받기 단추가 있다
it("도안 모양 그림은 칸 그대로 읽고 조절 · 배경 지우기가 잠긴다", async () => {
  const side = 64,
    rgba = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) rgba.set(x < 8 && y < 8 ? [255, 0, 0, 255] : [0, 0, 0, 255], 4 * (y * side + x));
  vi.mocked(readImageFrames).mockResolvedValue([{ width: side, height: side, rgba, ms: 100 }]);
  const { insert } = setup(blankPic(), [file]);
  expect(await screen.findByText("도안 칸에 맞춰 읽었어요")).toBeTruthy();
  expect(slider("확대").disabled).toBe(true);
  expect(slider("밝기").disabled).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>("switch", { name: "배경 지우기" }).disabled).toBe(true);
  fireEvent.click(btn("넣기"));
  const px = insert.mock.calls[0][0].c.px[0] as number[];
  expect(px[0]).toBe(1);
  expect(px.filter(Boolean)).toHaveLength(1);
});
it("일반 그림은 도안으로 읽지 않고, 도안 받기 단추는 늘 있다", async () => {
  vi.mocked(readImageFrames).mockResolvedValue([frame]);
  setup(blankPic(), [file]);
  expect(btn("도안 받기").disabled).toBe(false);
  await screen.findByLabelText("담을 위치");
  expect(screen.queryByText("도안 칸에 맞춰 읽었어요")).toBeNull();
  expect(slider("확대").disabled).toBe(false);
  fireEvent.click(btn("도안 받기")); // jsdom에는 canvas가 없어 내려받지 않고 넘어간다
});
