import "./dialogSetup";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { OK } from "../src/renderer/dev/fixtures";

afterEach(cleanup);

async function open(id: string, edit?: (s: typeof OK) => void) {
  const snap = structuredClone(OK);
  edit?.(snap);
  const fake = createFakeApi(snap);
  render(
    <MemoryRouter initialEntries={[`/presets?open=${id}`]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  await screen.findByRole("button", { name: "고치기" });
  return fake;
}

it("개발 빌드에서 이 프리셋을 지금 줄로 둔 큐브로 할 일을 시작한다", async () => {
  // 0번 큐브는 u1을 현재 아닌 줄에만 담았다: 그 큐브로 시작하면 다른 프리셋이 돈다
  const { api } = await open("u1", (s) => {
    s.cubes[0]!.settings.push({ usage: "u1", stage: "all" });
  });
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

it("지금 줄로 고른 큐브가 없으면 이유를 보이고 막는다", async () => {
  await open("u1", (s) => {
    s.cubes[1]!.settings.unshift({ usage: "u3", stage: "all" });
    s.cubes[5]!.settings = [{ usage: "u2", stage: "all" }];
  });
  expect((screen.getByRole("button", { name: "실행" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("이 프리셋을 지금 고른 큐브가 없어요")).toBeTruthy();
});

it("초안에서는 보이지 않는다", async () => {
  await open("u1");
  fireEvent.click(screen.getByRole("button", { name: "고치기" }));
  await screen.findByRole("button", { name: "검토하기" });
  expect(screen.queryByRole("textbox", { name: "테스트로 시킬 일" })).toBeNull();
});
