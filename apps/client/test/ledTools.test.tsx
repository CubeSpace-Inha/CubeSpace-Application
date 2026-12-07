import { pickWhite } from "./pickWhite";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LedEditor } from "../src/renderer/parts/LedEditor";
import { blankPic, paint } from "../src/renderer/model/picEdit";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const btn = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const click = (name: string) => fireEvent.click(btn(name));
const cell = (n: number) => btn(`1행 ${n}열`);
const selected = (s: string) => btn(s).getAttribute("aria-pressed") === "true";
const key = (k: string) => fireEvent.keyDown(window, { key: k });
it("도구 이름·단축키·선택 상태, 입력과 창 안에서는 도구 유지", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.getByRole("toolbar", { name: "그리기 도구" })).toBeTruthy();
  for (const [k, n] of [
    ["e", "지우개"],
    ["g", "채우기"],
    ["i", "스포이트"],
    ["b", "펜"],
    ["m", "좌우 대칭"],
  ]) {
    key(k);
    expect(selected(n)).toBe(true);
    expect(btn(n).title).toContain(k.toUpperCase());
  }
  click("칠할 색 고르기");
  fireEvent.keyDown(btn("닫기"), { key: "e" });
  click("닫기");
  expect(selected("펜")).toBe(true);
  click("이미지 넣기");
  fireEvent.keyDown(btn("닫기"), { key: "e" });
  click("닫기");
  expect(selected("펜")).toBe(true);
});
it("대칭 끌기는 한 단계, 키보드 되돌리기 · 다시 하기, 저장하면 기록 비움", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(btn("되돌리기").disabled).toBe(true);
  pickWhite();
  click("좌우 대칭");
  fireEvent.mouseDown(cell(1));
  fireEvent.mouseEnter(cell(2), { buttons: 1 });
  fireEvent.mouseUp(window);
  for (const n of [1, 2, 7, 8]) expect(cell(n).style.background).toBeTruthy();
  const mod = /Mac/i.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };
  fireEvent.keyDown(window, { key: "z", ...mod });
  expect(btn("되돌리기").disabled).toBe(true);
  expect(cell(8).style.background).toBe("");
  fireEvent.keyDown(window, { key: "Z", shiftKey: true, ...mod });
  expect(cell(7).style.background).toBeTruthy();
  click("저장");
  expect(btn("되돌리기").disabled).toBe(true);
});
it("채우기와 스포이트, 사용 중 색 단축키, 저장 시 팔레트 번호 정리", () => {
  const p = paint({ ...blankPic(), palette: ["#FFFFFF", "#111111", "#FF0000"] }, 0, 0, 3),
    save = vi.fn();
  render(<LedEditor initial={p} onSave={save} />);
  key("i");
  fireEvent.click(cell(1));
  expect(selected("펜")).toBe(true);
  key("g");
  fireEvent.click(cell(2));
  expect(cell(8).style.background).toBe("rgb(255, 0, 0)");
  click("되돌리기");
  expect(cell(8).style.background).toBe("");
  key("i");
  fireEvent.click(cell(2));
  expect(selected("지우개")).toBe(true);
  key("1");
  expect(selected("펜")).toBe(true);
  fireEvent.keyDown(window, { key: "Alt", altKey: true });
  expect(selected("스포이트")).toBe(true);
  fireEvent.keyUp(window, { key: "Alt" });
  expect(selected("펜")).toBe(true);
  click("저장");
  expect(save.mock.calls[0][0].palette).toEqual(["#FF0000"]);
  expect(save.mock.calls[0][0].frames[0].px[0]).toBe(1);
});
it("스포이트로 누른 채 옆 칸으로 움직여도 칠하지 않는다", () => {
  render(<LedEditor initial={paint(blankPic(), 0, 0, 1)} onSave={() => {}} />);
  expect(btn("스포이트").querySelector('svg [fill="currentColor"]')).toBeTruthy();
  click("스포이트");
  fireEvent.mouseDown(cell(1));
  fireEvent.mouseEnter(cell(2), { buttons: 1 });
  fireEvent.mouseUp(window);
  expect(cell(2).style.background).toBe("");
  expect(btn("되돌리기").disabled).toBe(true);
});
it("화면 스포이트로 가져온 색을 펜으로 쓰고 Esc 취소 시 유지한다", async () => {
  const open = vi
    .fn()
    .mockResolvedValueOnce({ sRGBHex: "#123456" })
    .mockRejectedValueOnce(new DOMException("", "AbortError"));
  vi.stubGlobal(
    "EyeDropper",
    class {
      open = open;
    },
  );
  render(<LedEditor initial={null} onSave={() => {}} />);
  click("스포이트");
  expect(open).toHaveBeenCalledTimes(1);
  await screen.findByText("#123456");
  expect(selected("펜")).toBe(true);
  fireEvent.click(cell(1));
  expect(cell(1).style.background).toBe("rgb(18, 52, 86)");
  key("i");
  await vi.waitFor(() => expect(selected("펜")).toBe(true));
  expect(open).toHaveBeenCalledTimes(2);
  expect(screen.getByText("#123456")).toBeTruthy();
});
