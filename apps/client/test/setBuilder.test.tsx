import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { App } from "../src/renderer/App";
import { OK } from "../src/renderer/dev/fixtures";
import { NO_PURPOSE, NO_SAMPLE } from "../src/renderer/model/setb";
import { createFakeApi } from "./fakeApi";

const DEV = "React와 TypeScript로 만드는 웹 앱 개발";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderAi() {
  const { api } = createFakeApi(OK);
  render(
    <MemoryRouter initialEntries={["/ai"]}>
      <App api={api} />
    </MemoryRouter>,
  );
  return api;
}
const fakeClock = () => vi.useFakeTimers();
const open = () => fireEvent.click(screen.getByRole("button", { name: "✦ 세팅 만들기" }));
const box = () => screen.getByRole("region", { name: "세팅 묶음 만들기" });
// 화면이 뜬 뒤 세팅 만들기를 누르기 전에 시계를 바꾸고(fakeClock), 초안이 끝나면 되돌린다. 화면이 뜬 뒤에만 가짜 시계를 쓴다(findBy는 진짜 시계가 필요하다)
const drafted = async () => {
  // 한 줄마다 상태가 바뀌어야 다음 타이머가 걸리므로 420 ms씩 따로 넘긴다
  for (let i = 0; i < 6; i++) await act(() => vi.advanceTimersByTimeAsync(420));
  vi.useRealTimers();
};

test("용도를 적고 세팅 만들기 → 초안 → 미리보기 → 저장하면 saveUsage를 부른다", async () => {
  const api = renderAi();
  const spy = vi.spyOn(api, "saveUsage");
  fireEvent.click(await screen.findByRole("button", { name: "웹 앱 개발" }));
  fakeClock();
  open();
  await drafted();
  fireEvent.click(within(box()).getByRole("button", { name: "미리보기" }));
  fireEvent.click(within(box()).getByRole("button", { name: "저장" }));
  expect(spy).toHaveBeenCalledWith(expect.objectContaining({ frame: "dev", flags: ["unverified"], name: DEV }));
  expect(spy.mock.calls[0]![0].stages).toHaveLength(4);
  expect(await screen.findByText(/묶음 저장 · 단계 파일 4개/)).toBeTruthy();
  expect(screen.queryByRole("region", { name: "세팅 묶음 만들기" })).toBeNull();
});

test("견본에 없는 용도는 안내 글과 견본 버튼 둘", async () => {
  renderAi();
  fireEvent.change(await screen.findByRole("textbox", { name: "용도" }), { target: { value: "게임 만들기" } });
  open();
  const b = within(box());
  expect(b.getByText(NO_SAMPLE)).toBeTruthy();
  expect(b.getAllByRole("button").filter((x) => x.getAttribute("aria-label") !== "세팅 만들기 닫기")).toHaveLength(2);
});

test("용도가 비면 세팅 만들기를 눌러도 안내 글만", async () => {
  renderAi();
  await screen.findByRole("textbox", { name: "용도" });
  open();
  expect(within(box()).getByText(NO_PURPOSE)).toBeTruthy();
  expect(within(box()).queryByRole("button", { name: "미리보기" })).toBeNull();
});

test("키워드를 고치면 완성하기 · 반영 못 함 경고가 뜬다", async () => {
  renderAi();
  fireEvent.click(await screen.findByRole("button", { name: "웹 앱 개발" }));
  fakeClock();
  open();
  await drafted();
  fireEvent.blur(within(box()).getByRole("textbox", { name: "기획 할 일 1" }), { target: { value: "천천히 하기" } });
  expect(within(box()).getByText("완성 호출 1번 · 고친 키워드는 AI가 문장으로 바꿔요")).toBeTruthy();
  fireEvent.click(within(box()).getByRole("button", { name: "완성하기" }));
  expect(within(box()).getByText("반영 못 함")).toBeTruthy();
});

test("saveUsage가 거절하면 글을 보이고 닫지 않는다", async () => {
  const api = renderAi();
  vi.spyOn(api, "saveUsage").mockRejectedValue(new Error("묶음 이름을 적어 주세요"));
  fireEvent.click(await screen.findByRole("button", { name: "웹 앱 개발" }));
  fakeClock();
  open();
  await drafted();
  fireEvent.click(within(box()).getByRole("button", { name: "미리보기" }));
  fireEvent.click(within(box()).getByRole("button", { name: "저장" }));
  expect(await screen.findByText("묶음 이름을 적어 주세요")).toBeTruthy();
  expect(box()).toBeTruthy();
});
