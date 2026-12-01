import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

function Where() {
  const l = useLocation();
  return <output aria-label="경로">{l.pathname + l.search}</output>;
}

// jsdom에는 PointerEvent가 없어 좌표와 단추가 빠진다: MouseEvent로 대신한다
window.PointerEvent ??= class extends MouseEvent {} as unknown as typeof PointerEvent;

let under: Element | null = null;
beforeEach(() => {
  under = null;
  document.elementFromPoint = () => under;
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
});

async function open(path: string, s: Snapshot = structuredClone(FIXTURES.good!)) {
  const fake = createFakeApi(s);
  const add = vi.spyOn(fake.api, "addCubeSetting");
  const remove = vi.spyOn(fake.api, "removeCubeSetting");
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={fake.api} />
      <Where />
    </MemoryRouter>,
  );
  await screen.findByRole("complementary", { name: path === "/home" ? "프리셋" : "프리셋 목록" });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  return { add, remove };
}
const where = () => screen.getByLabelText("경로").textContent;
const row = (name: RegExp) => screen.getAllByRole("button", { name })[0]!;
const hold = (el: Element) => {
  fireEvent.pointerDown(el, { clientX: 20, clientY: 20, button: 0 });
  act(() => void vi.advanceTimersByTime(350));
};
const zone = () => screen.getByRole("group", { name: "놓을 자리" });
const tile = (name: string) => within(zone()).getByText(name);
const drop = async (el: Element) => {
  under = el;
  fireEvent.pointerUp(el, { clientX: 5, clientY: 5 });
  await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
};
const status = () => document.querySelector(".toast")?.textContent;

it("프리셋 화면: 350 ms 누르면 놓을 자리가 나타나고 큐브 B에 놓으면 한 번 담긴다", async () => {
  const { add, remove } = await open("/presets");
  const r = row(/^발표 자료 프리셋/);
  fireEvent.pointerDown(r, { clientX: 20, clientY: 20, button: 0 });
  act(() => void vi.advanceTimersByTime(349));
  expect(screen.queryByRole("group", { name: "놓을 자리" })).toBeNull();
  act(() => void vi.advanceTimersByTime(1));
  expect(["A", "B", "C", "D", "E", "F"].every((n) => within(zone()).getByText(n))).toBe(true);
  await drop(tile("B"));
  expect(add).toHaveBeenCalledTimes(1);
  expect(add).toHaveBeenCalledWith(1, { usage: "u4", stage: "all" });
  expect(remove).not.toHaveBeenCalled();
  expect(status()).toBe("큐브 B에 ‘발표 자료’ 프리셋을 담았어요. 범위는 전체 과정");
  expect(screen.queryByRole("group", { name: "놓을 자리" })).toBeNull();
});

it("쓰지 않는 쪽에 놓으면 담긴 큐브마다 removeCubeSetting이 불린다", async () => {
  const { add, remove } = await open("/presets");
  hold(row(/^웹 앱 개발 프리셋/)); // 큐브 B · F에 담김
  await drop(screen.getByRole("group", { name: "쓰지 않는 프리셋에 놓기" }));
  expect(add).not.toHaveBeenCalled();
  expect(remove.mock.calls).toEqual([
    [1, "u1"],
    [5, "u1"],
  ]);
  expect(status()).toBe("큐브 B, F에서 ‘웹 앱 개발’ 프리셋을 뺐어요. 이제 쓰지 않는 프리셋이에요");
});

it("이미 전체 과정으로 담긴 큐브에 놓으면 아무 API도 부르지 않는다", async () => {
  const { add, remove } = await open("/presets");
  hold(row(/^강의 슬라이드 프리셋/)); // 큐브 D에 전체 과정
  await drop(tile("D"));
  expect(add).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

it("끌지 않고 350 ms 전에 떼고 누르면 지금처럼 열린다", async () => {
  await open("/presets");
  const r = row(/^발표 자료 프리셋/);
  fireEvent.pointerDown(r, { clientX: 20, clientY: 20, button: 0 });
  act(() => void vi.advanceTimersByTime(200));
  fireEvent.pointerUp(r);
  fireEvent.click(r);
  expect(r.getAttribute("aria-current")).toBe("true");
});

it("끌기를 마친 뒤 따라오는 click은 열지 않고, 그다음 보통 누름은 다시 연다", async () => {
  await open("/presets");
  const r = row(/^발표 자료 프리셋/);
  const other = row(/^버그 고치기 프리셋/);
  hold(r);
  await drop(tile("B"));
  fireEvent.click(r);
  expect(r.getAttribute("aria-current")).not.toBe("true");
  fireEvent.click(other);
  expect(other.getAttribute("aria-current")).toBe("true");
});

it("누르고 350 ms 안에 8 px 넘게 움직이면 끌기가 시작되지 않는다", async () => {
  const { add } = await open("/presets");
  const r = row(/^발표 자료 프리셋/);
  fireEvent.pointerDown(r, { clientX: 20, clientY: 20, button: 0 });
  fireEvent.pointerMove(document, { clientX: 30, clientY: 20 });
  act(() => void vi.advanceTimersByTime(400));
  expect(screen.queryByRole("group", { name: "놓을 자리" })).toBeNull();
  expect(add).not.toHaveBeenCalled();
});

it("끄는 중 Esc를 누르면 아무 API도 불리지 않는다", async () => {
  const { add, remove } = await open("/presets");
  hold(row(/^발표 자료 프리셋/));
  under = tile("B");
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.pointerUp(document, { clientX: 5, clientY: 5 });
  expect(screen.queryByRole("group", { name: "놓을 자리" })).toBeNull();
  expect(add).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

it("지금 화면의 프리셋 바 줄도 끌려서 큐브 글자에 놓으면 담긴다", async () => {
  const { add } = await open("/home");
  hold(row(/^발표 자료 프리셋/));
  await drop(tile("C"));
  expect(add).toHaveBeenCalledWith(2, { usage: "u4", stage: "all" });
  expect(where()).toBe("/home");
});

it("지금 화면에서는 그림의 큐브에 놓아도 담긴다", async () => {
  const { add } = await open("/home");
  hold(row(/^발표 자료 프리셋/));
  const cube = document.querySelector<HTMLElement>('button.cube[data-cube="E"]')!;
  await drop(cube);
  expect(add).toHaveBeenCalledWith(4, { usage: "u4", stage: "all" });
});

it("지금 화면: 끌기를 마친 뒤 따라오는 click은 프리셋 화면으로 보내지 않는다", async () => {
  await open("/home");
  const r = row(/^발표 자료 프리셋/);
  hold(r);
  await drop(tile("B"));
  fireEvent.click(r);
  expect(where()).toBe("/home");
});

it("지금 화면: 짧게 누르면 그 프리셋이 열린 프리셋 화면으로 간다", async () => {
  await open("/home");
  const r = row(/^발표 자료 프리셋/);
  fireEvent.pointerDown(r, { clientX: 20, clientY: 20, button: 0 });
  fireEvent.pointerUp(r);
  fireEvent.click(r);
  expect(where()).toBe("/presets?open=u4");
});

it("Esc로 그만둔 뒤 다른 곳에서 손을 떼도 그다음 보통 누름은 열린다", async () => {
  await open("/presets");
  const r = row(/^발표 자료 프리셋/);
  const other = row(/^버그 고치기 프리셋/);
  hold(r);
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.pointerUp(document.body, { clientX: 400, clientY: 400 });
  await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
  fireEvent.click(other);
  expect(other.getAttribute("aria-current")).toBe("true");
});
