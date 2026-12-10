import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it } from "vitest";
import type { ShellApi } from "../src/shell";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";

afterEach(cleanup);

// 가짜 API와 MemoryRouter로 <App api={api} />를 그린다
function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={createFakeApi().api} />
    </MemoryRouter>,
  );
}

it("메뉴에 네 화면이 순서대로 있고 AI와 설정을 누르면 해당 화면이 열린다", async () => {
  renderAt("/home");
  const nav = await screen.findByRole("navigation", { name: "화면" });
  const header = screen.getByRole("banner");
  expect(header.contains(nav)).toBe(true);
  expect(await within(header).findByRole("heading", { level: 2 })).toBeTruthy();
  const items = within(nav).getAllByRole("button");
  expect(items.map((button) => button.getAttribute("aria-label"))).toEqual(["홈", "AI 프리셋", "LED 설정", "설정"]);
  expect(items.every((button) => button.textContent === "")).toBe(true);
  const theme = within(header).getByRole("button", { name: /보기$/ });
  expect(header.lastElementChild).toBe(theme);
  expect(within(nav).getByRole("button", { name: "홈", current: "page" })).toBeTruthy();
  fireEvent.click(within(nav).getByRole("button", { name: "AI 프리셋" }));
  expect(screen.getByRole("heading", { level: 1, name: "프리셋" })).toBeTruthy();
  expect(within(nav).getByRole("button", { name: "AI 프리셋", current: "page" })).toBeTruthy();
  const settings = screen.getByRole("button", { name: "설정" });
  fireEvent.click(settings);
  expect(screen.getByRole("heading", { level: 1, name: "설정" })).toBeTruthy();
  expect(settings.getAttribute("aria-current")).toBe("page");
  fireEvent.click(within(nav).getByRole("button", { name: "홈" }));
  expect(screen.getByRole("heading", { level: 1, name: "지금" })).toBeTruthy();
  expect(within(nav).getByRole("button", { name: "홈", current: "page" })).toBeTruthy();
});

it("모르는 경로는 지금 화면으로 간다", async () => {
  renderAt("/windows");
  expect(await screen.findByRole("heading", { level: 1, name: "지금" })).toBeTruthy();
});

it("홈 패드는 받은 LED 그림을 갱신하고 USB가 끊기면 불을 끈다", async () => {
  const fake = createFakeApi();
  const s = await fake.api.getSnapshot();
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  const pad = await screen.findByRole("button", { name: "패드, USB 연결됨" });
  const lights = () => pad.querySelectorAll(".pad-led-layer g path");
  expect(lights().length).toBeGreaterThan(0);
  const cells = ".".repeat(383) + "r";
  act(() => fake.push({ ...s, pad: { ...s.pad, cells } }));
  expect(lights()).toHaveLength(1);
  expect(lights()[0]?.getAttribute("fill")).toBe("#ff383c");
  act(() => fake.push({ ...s, pad: { ...s.pad, cells, session: "lost" } }));
  expect(lights()).toHaveLength(0);
});

it("아래쪽 연결 상태 보기 단추는 없다(#28)", async () => {
  renderAt("/home");
  await screen.findByRole("heading", { level: 1, name: "지금" });
  expect(screen.queryByTitle("연결 상태 보기")).toBeNull();
  expect(screen.queryByTitle("장치 갤러리 보기")).toBeNull();
});

it("테마 단추가 밝게와 어둡게를 오간다", async () => {
  renderAt("/home");
  fireEvent.click(await screen.findByRole("button", { name: /어둡게 보기|밝게 보기/ }));
  expect(document.documentElement.dataset.theme).toMatch(/dark|light/);
});

it("shell.onGo로 설정의 AI 묶음 경로가 오면 그 묶음이 열린다", async () => {
  let go: (path: string) => void = () => {};
  const shell: ShellApi = {
    pickFolder: () => Promise.resolve(null),
    closeAiWindow: () => {},
    openAiWindow: () => Promise.resolve(),
    openMain: () => Promise.resolve(),
    openAccess: () => Promise.resolve(),
    openLink: () => Promise.resolve(false),
    openAiFile: () => Promise.resolve(),
    onGo: (l) => ((go = l), () => {}),
  };
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <App api={createFakeApi().api} shell={shell} />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { level: 1, name: "지금" });
  act(() => go("/settings?group=ai"));
  expect(await screen.findByRole("heading", { level: 1, name: "설정" })).toBeTruthy();
  const groups = screen.getByRole("navigation", { name: "설정 묶음" });
  expect(within(groups).getByRole("button", { name: "AI" }).getAttribute("aria-current")).toBe("true");
});

it("onGo가 듣기 시작한 뒤 그때그때 오는 경로와 시작할 때 전달받는 경로 모두로 화면을 옮긴다", async () => {
  let go: (path: string) => void = () => {};
  const shell: ShellApi = {
    pickFolder: () => Promise.resolve(null),
    closeAiWindow: () => {},
    openAiWindow: () => Promise.resolve(),
    openMain: () => Promise.resolve(),
    openAccess: () => Promise.resolve(),
    openLink: () => Promise.resolve(false),
    openAiFile: () => Promise.resolve(),
    onGo: (l) => {
      go = l;
      l("/presets"); // preload가 ready 답으로 받은 밀린 경로
      return () => {};
    },
  };
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <App api={createFakeApi().api} shell={shell} />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("heading", { level: 1, name: "프리셋" })).toBeTruthy();
  act(() => go("/home"));
  expect(await screen.findByRole("heading", { level: 1, name: "지금" })).toBeTruthy();
});
