import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  return { add, remove, rotate: vi.spyOn(fake.api, "setPresetInRotation") };
}
const where = () => screen.getByLabelText("경로").textContent;
const row = (name: RegExp) => screen.getAllByRole("button", { name })[0]!;
const hold = (el: Element) => {
  fireEvent.pointerDown(el, { clientX: 20, clientY: 20, button: 0 });
  act(() => void vi.advanceTimersByTime(350));
};
const list = (name: string) => document.querySelector<HTMLElement>(`[data-preset-list="${name}"]`)!;
const cube = (name: string) => document.querySelector<HTMLElement>(`button.device-button[data-cube="${name}"]`)!;
const drop = async (el: Element, y = 5) => {
  under = el;
  fireEvent.pointerUp(el, { clientX: 5, clientY: y });
  await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
};
const status = () => document.querySelector(".toast")?.textContent;

it.each(["/home", "/presets"])("%s 구분선의 위아래 여백에 놓으면 해당 목록으로 이동한다", async (path) => {
  const { rotate } = await open(path);
  const panel = screen.getByRole("complementary", { name: path === "/home" ? "프리셋" : "프리셋 목록" });
  const divider = panel.querySelector("[data-preset-divider]")!;
  vi.spyOn(divider, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 150, 200, 30));
  hold(row(/^발표 자료 프리셋/));
  expect(screen.queryByRole("group", { name: "놓을 자리" })).toBeNull();
  under = panel;
  fireEvent.pointerMove(document, { clientX: 5, clientY: 149 });
  expect(panel.getAttribute("data-drop-over")).toBe("rotation");
  fireEvent.pointerMove(document, { clientX: 5, clientY: 150 });
  expect(panel.getAttribute("data-drop-over")).toBe("unused");
  under = document.body;
  fireEvent.pointerMove(document, { clientX: 0, clientY: 0 });
  expect(panel.hasAttribute("data-drop-over")).toBe(false);
  await drop(panel, 149);
  expect(panel.hasAttribute("data-drop-over")).toBe(false);
  hold(row(/^발표 자료 프리셋/));
  vi.spyOn(panel.querySelector("[data-preset-divider]")!, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 150, 200, 30),
  );
  await drop(panel, 150);
  expect(rotate.mock.calls).toEqual([
    ["u4", true, null],
    ["u4", false, null],
  ]);
});

it("보관함에 놓으면 공유 목록과 모든 큐브의 배정을 한 번에 해제한다", async () => {
  const { rotate } = await open("/presets");
  hold(row(/^웹 앱 개발 프리셋/));
  await drop(list("unused"));
  expect(rotate).toHaveBeenCalledWith("u1", false, null);
  expect(status()).toBe("‘웹 앱 개발’ 프리셋을 보관함으로 옮겼어요. 큐브 B, F의 배정을 해제했어요");
});

it.each(["/home", "/presets"])("%s에서 보관한 프리셋을 빈 전환 목록에 놓고 다시 보관한다", async (path) => {
  const s = structuredClone(FIXTURES.good!);
  for (const u of s.usages) u.inRotation = false;
  for (const c of s.cubes) c.settings = [];
  const { add, rotate } = await open(path, s);
  hold(row(/^발표 자료 프리셋/));
  await drop(list("rotation"));
  expect(rotate).toHaveBeenCalledWith("u4", true, null);
  expect(add).not.toHaveBeenCalled();
  hold(row(/^발표 자료 프리셋/));
  await drop(row(/^웹 앱 개발 프리셋/));
  expect(rotate.mock.calls).toEqual([
    ["u4", true, null],
    ["u4", false, null],
  ]);
});

it("이미 전체 과정으로 담긴 큐브에 놓으면 아무 API도 부르지 않는다", async () => {
  const { add, remove } = await open("/home");
  hold(row(/^강의 슬라이드 프리셋/)); // 큐브 D에 전체 과정
  await drop(cube("D"));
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
  await drop(list("rotation"));
  fireEvent.click(r);
  expect(r.getAttribute("aria-current")).not.toBe("true");
  fireEvent.click(other);
  expect(other.getAttribute("aria-current")).toBe("true");
});

it.each(["/home", "/presets"])("%s에서 마우스를 누르고 바로 움직여도 반대 목록으로 옮긴다", async (path) => {
  const { rotate } = await open(path);
  if (path === "/home") {
    fireEvent.click(document.querySelector('button.device-button[data-dev="B"]')!);
    fireEvent.click(screen.getByRole("button", { name: "프리셋 변경" }));
  }
  const dragToList = async (name: string) => {
    fireEvent.pointerDown(row(/^발표 자료 프리셋/), { clientX: 20, clientY: 20, button: 0 });
    fireEvent.pointerMove(document, { clientX: 30, clientY: 20 });
    await drop(list(name));
  };
  await dragToList("rotation");
  await dragToList("unused");
  expect(rotate.mock.calls).toEqual([
    ["u4", true, null],
    ["u4", false, null],
  ]);
});

it("끄는 중 Esc를 누르면 아무 API도 불리지 않는다", async () => {
  const { add, remove } = await open("/presets");
  hold(row(/^발표 자료 프리셋/));
  under = list("rotation");
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.pointerUp(document, { clientX: 5, clientY: 5 });
  expect(screen.queryByRole("group", { name: "놓을 자리" })).toBeNull();
  expect(add).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

it("지금 화면의 프리셋 바 줄도 끌려서 큐브 글자에 놓으면 담긴다", async () => {
  const { add } = await open("/home");
  hold(row(/^발표 자료 프리셋/));
  await drop(cube("C"));
  expect(add).toHaveBeenCalledWith(2, { usage: "u4", stage: "all" });
  expect(where()).toBe("/home");
});

it("지금 화면에서는 그림의 큐브에 놓아도 담긴다", async () => {
  const { add } = await open("/home");
  hold(row(/^발표 자료 프리셋/));
  const cube = document.querySelector<HTMLElement>('button.device-button[data-cube="E"]')!;
  await drop(cube);
  expect(add).toHaveBeenCalledWith(4, { usage: "u4", stage: "all" });
});

it("지금 화면: 끌기를 마친 뒤 따라오는 click은 프리셋 화면으로 보내지 않는다", async () => {
  await open("/home");
  const r = row(/^발표 자료 프리셋/);
  hold(r);
  await drop(list("rotation"));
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

it.each(["/home", "/presets"])("%s에서 선이 표시된 두 항목 사이에 넣고 같은 목록의 맨 앞으로 옮긴다", async (path) => {
  await open(path);
  const target = row(/^강의 슬라이드 프리셋/).closest<HTMLElement>("[data-preset-row]")!;
  vi.spyOn(target, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 60, 200, 40));
  hold(row(/^발표 자료 프리셋/));
  under = target;
  fireEvent.pointerMove(document, { clientX: 10, clientY: 65 });
  expect(target.dataset.insertEdge).toBe("before");
  await drop(target, 65);
  const order = () =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-preset-row]"), (el) => el.dataset.presetRow);
  expect(order().slice(0, 3)).toEqual(["u1", "u4", "u2"]);
  const first = row(/^웹 앱 개발 프리셋/).closest<HTMLElement>("[data-preset-row]")!;
  vi.spyOn(first, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 10, 200, 40));
  hold(row(/^발표 자료 프리셋/));
  await drop(first, 14);
  expect(order().slice(0, 3)).toEqual(["u4", "u1", "u2"]);
});

it.each(["before", "after"])("두 열에서 포인터 아래 항목의 %s 경계를 쓴다", async (edge) => {
  await open("/home");
  const panel = screen.getByRole("complementary", { name: "프리셋" });
  const rows = Array.from(panel.querySelectorAll<HTMLElement>(".plist:first-of-type [data-preset-row]"));
  rows.forEach((el, i) =>
    vi
      .spyOn(el, "getBoundingClientRect")
      .mockReturnValue(new DOMRect((i % 2) * 200, 100 + Math.floor(i / 2) * 60, 180, 60)),
  );
  const right = rows[1]!;
  hold(row(/^발표 자료 프리셋/));
  under = right.querySelector("button")!;
  const y = edge === "before" ? 112 : 148;
  fireEvent.pointerMove(document, { clientX: 250, clientY: y });
  expect(right.dataset.insertEdge).toBe(edge);
  await drop(under, y);
  const order = Array.from(panel.querySelectorAll<HTMLElement>("[data-preset-row]"), (el) => el.dataset.presetRow);
  expect(order.indexOf("u4")).toBe(edge === "before" ? 1 : 2);
});

it("프리셋을 길게 누른 뒤 자기 자리에 놓으면 순서를 바꾸지 않는다", async () => {
  const { rotate } = await open("/home");
  const source = row(/^강의 슬라이드 프리셋/);
  const first = row(/^웹 앱 개발 프리셋/).closest<HTMLElement>("[data-preset-row]")!;
  vi.spyOn(first, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 100, 180, 60));
  under = source;
  hold(source);
  await drop(source, 110);
  expect(rotate).not.toHaveBeenCalled();
});
