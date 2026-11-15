import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { App } from "../src/renderer/App";
import { OK } from "../src/renderer/dev/fixtures";
import { createFakeApi } from "./fakeApi";

afterEach(cleanup);

// jsdom에는 모달 열기가 없어 open 속성으로 흉내 낸다
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});

function renderAi(s = OK) {
  const { api } = createFakeApi(s);
  render(
    <MemoryRouter initialEntries={["/ai"]}>
      <App api={api} />
    </MemoryRouter>,
  );
  return api;
}

test("저장한 용도 목록이 스냅샷의 usages를 그린다", async () => {
  renderAi();
  const list = (await screen.findByRole("region", { name: "저장한 용도" })) as HTMLElement;
  expect(within(list).getByText("웹 앱 개발")).toBeTruthy();
  expect(within(list).getByText("강의 슬라이드")).toBeTruthy();
  expect(within(list).getByText("미검증")).toBeTruthy();
});

test("용도가 없으면 빈 목록 글", async () => {
  renderAi({ ...OK, usages: [] });
  expect(
    await screen.findByText("아직 저장한 용도가 없어요. 위에 용도를 적고 세팅을 만들면 여기에 모여요."),
  ).toBeTruthy();
});

test("큐브에 담기: 단계 하나를 골라 큐브 A에 덧붙인다", async () => {
  const api = renderAi();
  const spy = vi.spyOn(api, "addCubeSetting");
  fireEvent.click(await screen.findByRole("button", { name: "웹 앱 개발 큐브에 담기" }));
  fireEvent.click(screen.getByRole("radio", { name: "단계 하나" }));
  fireEvent.click(screen.getByRole("radio", { name: "설계" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /큐브 A/ }));
  expect(spy).toHaveBeenCalledWith(0, { usage: "u1", stage: "design" });
});

test("큐브에 담기: 기본은 사이클 전체", async () => {
  const api = renderAi();
  const spy = vi.spyOn(api, "addCubeSetting");
  fireEvent.click(await screen.findByRole("button", { name: "웹 앱 개발 큐브에 담기" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /큐브 A/ }));
  expect(spy).toHaveBeenCalledWith(0, { usage: "u1", stage: "all" });
});

test("지우기는 한 번 더 눌러야 한다", async () => {
  const api = renderAi();
  const spy = vi.spyOn(api, "deleteUsage");
  const del = await screen.findByRole("button", { name: "웹 앱 개발 지우기" });
  fireEvent.click(del);
  expect(spy).not.toHaveBeenCalled();
  expect(del.textContent).toBe("한 번 더 눌러 지우기");
  fireEvent.click(del);
  expect(spy).toHaveBeenCalledWith("u1");
  await waitFor(() => expect(screen.queryByRole("button", { name: "웹 앱 개발 지우기" })).toBeNull());
});

test("줄을 누르면 미리보기에 단계 파일이 뜬다", async () => {
  renderAi();
  fireEvent.click(await screen.findByRole("button", { name: "웹 앱 개발 미리보기" }));
  fireEvent.click(screen.getByRole("button", { name: "설계" }));
  expect(document.querySelector(".upre")!.textContent).toContain("stage: design");
});

test("예시 버튼이 용도 칸을 채우고 상태 줄이 바뀐다", async () => {
  renderAi();
  expect(await screen.findByText("어떤 종류의 일에 쓸 세팅인지 적어 주세요")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "웹 앱 개발" }));
  expect((screen.getByRole("textbox", { name: "용도" }) as HTMLTextAreaElement).value).toContain("웹 앱 개발");
  expect(screen.getByText("준비됐어요 · ✦ 세팅 만들기를 눌러 주세요")).toBeTruthy();
  expect((screen.getByRole("button", { name: "✦ 세팅 만들기" }) as HTMLButtonElement).disabled).toBe(false);
});

test("옛 흐름은 없다", async () => {
  renderAi();
  await screen.findByRole("region", { name: "저장한 용도" });
  expect(screen.queryByRole("button", { name: "▶ 시작" })).toBeNull();
  expect(screen.queryByText("추천으로 채우기")).toBeNull();
  expect(screen.queryByText("✦ 추천으로 채우기")).toBeNull();
});
