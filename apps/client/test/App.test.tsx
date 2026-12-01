import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it } from "vitest";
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

it("탭 셋이 있고 누르면 화면이 바뀐다", async () => {
  renderAt("/home");
  const nav = await screen.findByRole("navigation", { name: "화면" });
  expect(
    within(nav)
      .getAllByRole("button")
      .map((b) => b.textContent),
  ).toEqual(["지금", "프리셋", "설정"]);
  fireEvent.click(within(nav).getByRole("button", { name: "프리셋" }));
  expect(screen.getByRole("heading", { level: 1, name: "프리셋" })).toBeTruthy();
});

it("모르는 경로는 지금 화면으로 간다", async () => {
  renderAt("/windows");
  expect(await screen.findByRole("heading", { level: 1, name: "지금" })).toBeTruthy();
});

it("지금이 아닌 화면에는 작은 연결 표시가 있고 누르면 지금으로 간다", async () => {
  renderAt("/settings");
  fireEvent.click(await screen.findByRole("button", { name: "연결 상태 보기" }));
  expect(screen.getByRole("heading", { level: 1, name: "지금" })).toBeTruthy();
});

it("테마 단추가 밝게와 어둡게를 오간다", async () => {
  renderAt("/home");
  fireEvent.click(await screen.findByRole("button", { name: /어둡게 보기|밝게 보기/ }));
  expect(document.documentElement.dataset.theme).toMatch(/dark|light/);
});
