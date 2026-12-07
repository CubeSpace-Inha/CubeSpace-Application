import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
function setup(base = blankPic(), files: File[] = []) {
  const insert = vi.fn(),
    close = vi.fn();
  function Host() {
    const [prefs, set] = useState(DEFAULT_PREFS);
    return <ImageImport base={base} files={files} prefs={prefs} onPrefs={set} onInsert={insert} onClose={close} />;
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
