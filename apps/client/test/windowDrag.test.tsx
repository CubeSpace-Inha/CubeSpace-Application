import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { windowDropOk } from "../src/renderer/model/windowDrop";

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

async function open(s: Snapshot = structuredClone(FIXTURES.good!)) {
  const fake = createFakeApi(s);
  const bind = vi.spyOn(fake.api, "setCubeWindow");
  const mode = vi.spyOn(fake.api, "setMode");
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  await screen.findByRole("complementary", { name: "프리셋" });
  fireEvent.click(screen.getByRole("button", { name: "창" }));
  await screen.findByRole("complementary", { name: "창" });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  return { bind, mode };
}
const row = (name: RegExp) => screen.getAllByRole("button", { name })[0]!;
const cube = (name: string) => document.querySelector<HTMLElement>(`button.device-button[data-cube="${name}"]`)!;
const hold = (el: Element) => {
  fireEvent.pointerDown(el, { clientX: 20, clientY: 20, button: 0 });
  act(() => void vi.advanceTimersByTime(350));
};
const drop = async (el: Element) => {
  under = el;
  fireEvent.pointerUp(el, { clientX: 5, clientY: 5 });
  await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
};
const status = () => document.querySelector(".toast")?.textContent;

it("창 목록에서 창 줄을 창 모드 큐브에 끌어다 놓으면 그 큐브에 묶는다", async () => {
  const { bind, mode } = await open();
  hold(row(/^발표 연습 영상 창/));
  under = cube("C");
  fireEvent.pointerMove(document, { clientX: 5, clientY: 5 });
  expect(cube("C").classList.contains("dover")).toBe(true);
  await drop(cube("C"));
  expect(mode).not.toHaveBeenCalled();
  expect(bind).toHaveBeenCalledWith(2, "w4");
  expect(status()).toBe("큐브 C에 발표 연습 영상 창을 묶었어요");
});

it("AI 모드 큐브에 놓으면 창 모드로 바꾼 뒤 묶는다", async () => {
  const { bind, mode } = await open();
  hold(row(/^중간 발표 창/));
  await drop(cube("B"));
  expect(mode).toHaveBeenCalledWith(1, "window");
  expect(bind).toHaveBeenCalledWith(1, "w5");
  expect(status()).toBe("큐브 B에 중간 발표 창을 묶었어요 · 창 모드로 바꿨어요");
});

it("다른 큐브가 맡은 창은 그 큐브에 놓을 수 없다", async () => {
  const { bind } = await open();
  hold(row(/^cube-space 창/));
  under = cube("C");
  fireEvent.pointerMove(document, { clientX: 5, clientY: 5 });
  expect(cube("C").classList.contains("dover")).toBe(false);
  await drop(cube("C"));
  expect(bind).not.toHaveBeenCalled();
});

it("놓을 수 있는 자리: 다른 큐브 창 · 이미 맡은 창은 아니다", () => {
  const s = FIXTURES.good!;
  expect(windowDropOk(s, "w4", 2)).toBe(true); // 빈 창 → 창 모드 C
  expect(windowDropOk(s, "w4", 1)).toBe(true); // 빈 창 → AI 모드 B
  expect(windowDropOk(s, "w1", 2)).toBe(false); // A가 맡은 창
  expect(windowDropOk(s, "w1", 0)).toBe(false); // A가 이미 맡고 있다
});
