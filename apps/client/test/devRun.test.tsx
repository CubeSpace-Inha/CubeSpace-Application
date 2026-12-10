import "./dialogSetup";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";

afterEach(cleanup);

async function open(id: string) {
  const fake = createFakeApi();
  render(
    <MemoryRouter initialEntries={[`/presets?open=${id}`]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  await screen.findByRole("button", { name: "고치기" });
  return fake;
}

it("개발 빌드에서 담은 큐브로 할 일을 시작한다", async () => {
  const { api } = await open("u1");
  const start = vi.spyOn(api, "startAi").mockResolvedValue();
  fireEvent.change(screen.getByRole("textbox", { name: "테스트로 시킬 일" }), { target: { value: "표지를 고쳐 줘" } });
  fireEvent.click(screen.getByRole("button", { name: "실행" }));
  expect(start).toHaveBeenCalledWith(1, "표지를 고쳐 줘", expect.any(Object));
});

it("담은 큐브가 없으면 실행을 막는다", async () => {
  await open("u4");
  expect((screen.getByRole("textbox", { name: "테스트로 시킬 일" }) as HTMLInputElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "실행" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("이 프리셋을 담은 큐브가 없어요")).toBeTruthy();
});

it("초안에서는 보이지 않는다", async () => {
  await open("u1");
  fireEvent.click(screen.getByRole("button", { name: "고치기" }));
  await screen.findByRole("button", { name: "검토하기" });
  expect(screen.queryByRole("textbox", { name: "테스트로 시킬 일" })).toBeNull();
});
