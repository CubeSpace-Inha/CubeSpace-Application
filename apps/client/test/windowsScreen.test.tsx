import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test } from "vitest";
import { App } from "../src/renderer/App";
import { OK } from "../src/renderer/dev/fixtures";
import { createFakeApi } from "./fakeApi";

afterEach(cleanup);

async function monitorButtons(count: number) {
  render(
    <MemoryRouter initialEntries={["/windows"]}>
      <App api={createFakeApi({ ...OK, monitor: { no: 1, count } }).api} />
    </MemoryRouter>,
  );
  const prev = await screen.findByRole("button", { name: "이전 모니터" });
  const next = screen.getByRole("button", { name: "다음 모니터" });
  return [prev, next] as HTMLButtonElement[];
}

test("모니터가 하나면 모니터 바꾸기 버튼을 막는다", async () => {
  const [prev, next] = await monitorButtons(1);
  expect(prev!.disabled).toBe(true);
  expect(next!.disabled).toBe(true);
});

test("모니터가 둘이면 모니터 바꾸기 버튼을 쓸 수 있다", async () => {
  const [prev, next] = await monitorButtons(2);
  expect(prev!.disabled).toBe(false);
  expect(next!.disabled).toBe(false);
});

const renderWindows = (s = OK) =>
  render(
    <MemoryRouter initialEntries={["/windows"]}>
      <App api={createFakeApi(s).api} />
    </MemoryRouter>,
  );

test("창 화면에는 창을 바꾸거나 조작하는 버튼이 없다", async () => {
  renderWindows();
  await screen.findByText("창 세션");
  for (const name of [
    /이 큐브에 배정/,
    "다른 창으로 바꾸기",
    "묶음 풀기",
    "무엇을 열지 고르기",
    "창 켜기·끄기",
    "창 닫기",
    "왼쪽 절반",
    "최소화·올리기",
    "항상 위",
  ])
    expect(screen.queryByRole("button", { name })).toBeNull();
});

test("관리자 권한 창 줄에 안내 글이 있다", async () => {
  renderWindows();
  expect(await screen.findByText("관리자 권한으로 실행된 창은 옮길 수 없어요")).toBeTruthy();
});

test("미배정 탭이 비면 안내 글", async () => {
  const windows = OK.windows.map((w) => ({ ...w, owner: w.owner ?? "A" }));
  renderWindows({ ...OK, windows });
  fireEvent.click(await screen.findByRole("button", { name: "미배정 · 0" }));
  expect(screen.getByText("모든 세션이 배정되어 있어요.")).toBeTruthy();
});

test("등록된 큐브가 없어도 열린 창 목록은 보인다", async () => {
  const windows = OK.windows.slice(0, 2).map((w) => ({ ...w, owner: null }));
  renderWindows({ ...OK, cubes: [], windows, layout: [] });
  expect(await screen.findByRole("button", { name: "전체 세션 · 2" })).toBeTruthy();
  expect(screen.getByText(/VS Code/)).toBeTruthy();
  expect(screen.getByText("등록된 큐브가 없어요. 설정에서 장치를 추가해 주세요.")).toBeTruthy();
});
