import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
// #53 칸 그림: 칸 범위에 맞춰 확대 · 위치를 잡고 칸 맞춤을 켠다(끌 수 있고, 확대 · 위치는 계속 바꿀 수 있다)
function screenFrame() {
  // 여백 13 · 칸 24 · 틈 6 · 배경 20 · 꺼진 칸 43(받은 GIF 모양), 칸 0만 빨강
  const side = 260,
    rgba = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const gx = x - 13,
        gy = y - 13;
      const inTile = gx >= 0 && gy >= 0 && gx < 240 && gy < 240 && gx % 30 < 24 && gy % 30 < 24;
      const first = inTile && gx < 24 && gy < 24;
      rgba.set(first ? [255, 0, 0, 255] : inTile ? [43, 43, 43, 255] : [20, 20, 20, 255], 4 * (y * side + x));
    }
  return { width: side, height: side, rgba, ms: 100 };
}
it("칸 그림은 칸 맞춤이 켜지고 확대가 칸 범위에 맞고, 칸 가운데 색만 넣는다", async () => {
  vi.mocked(readImageFrames).mockResolvedValue([screenFrame()]);
  const { insert } = setup(blankPic(), [file]);
  expect(await screen.findByText("칸 맞춤으로 읽어요")).toBeTruthy();
  await waitFor(() =>
    expect(screen.getByRole("switch", { name: "칸 맞춤" }).getAttribute("aria-checked")).toBe("true"),
  );
  expect(slider("확대").disabled).toBe(false);
  expect(slider("확대").value).toBe("111");
  expect(screen.getByText("111%")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("switch", { name: "배경 지우기" }).disabled).toBe(true);
  fireEvent.click(btn("넣기"));
  const c = insert.mock.calls[0][0].c;
  expect(c.palette).toEqual(["#FF0000"]);
  expect((c.px[0] as number[]).flatMap((v, i) => (v ? [i] : []))).toEqual([0]);
});
it("칸 맞춤을 끄면 전처럼 읽고, 일반 그림은 칸 맞춤이 꺼져 있다", async () => {
  vi.mocked(readImageFrames).mockResolvedValue([frame]);
  setup(blankPic(), [file]);
  await screen.findByLabelText("담을 위치");
  expect(screen.queryByText("칸 맞춤으로 읽어요")).toBeNull();
  expect(screen.getByRole("switch", { name: "칸 맞춤" }).getAttribute("aria-checked")).toBe("false");
  expect(btn("도안 받기").disabled).toBe(false);
  fireEvent.click(btn("도안 받기")); // jsdom에는 canvas가 없어 내려받지 않고 넘어간다
});
it("넣을 수 없는 파일은 몇 개인지와 형식 · 크기 한도를 알린다", async () => {
  setup();
  // 형식만 한 줄, 크기 · 장 수 한도는 마우스를 올리면 보인다
  expect(screen.getByText("PNG · GIF · JPG · WebP").getAttribute("title")).toBe("10 MB 이하 · 움직이는 그림 16장까지");
  fireEvent.change(screen.getByTestId("led-file"), {
    target: {
      files: [new File(["x"], "memo.txt", { type: "text/plain" }), new File(["x"], "a.svg", { type: "image/svg+xml" })],
    },
  });
  expect((await screen.findByRole("alert")).textContent).toBe(
    "2개는 넣을 수 없어요 (PNG · GIF · JPG · WebP, 10 MB 이하)",
  );
  expect(screen.getByTestId("led-file").getAttribute("accept")).toBe("image/png,image/gif,image/jpeg,image/webp");
});
