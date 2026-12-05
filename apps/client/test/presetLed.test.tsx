import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const settle = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const sheet = () => screen.getByRole("complementary", { name: "프리셋" });

async function open(path: string) {
  const fake = createFakeApi(FIXTURES.good!);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  await settle();
  return fake;
}
const usage = async (fake: Awaited<ReturnType<typeof open>>, id: string) =>
  (await fake.api.getSnapshot()).usages.find((u) => u.id === id)!;

it("LED 없는 프리셋은 지금처럼 틀 아이콘을 보인다", async () => {
  await open("/presets?open=u1");
  expect(within(sheet()).getByRole("button", { name: "프리셋 LED 고치기" }).querySelector("svg.face")).toBeTruthy();
  expect(within(sheet()).queryByRole("img", { name: "프리셋 LED" })).toBeNull();
});

it("만드는 중인 초안에서 LED를 칠해 저장하면, 초안을 저장한 프리셋에 led가 있다", async () => {
  const fake = await open("/presets");
  press("새 프리셋");
  fireEvent.change(screen.getByRole("textbox", { name: "용도" }), { target: { value: "파이썬으로 통계 내기" } });
  press("보내기");
  await settle();
  for (let i = 0; i < 5; i++) await tick(750);
  press("프리셋 LED 고치기");
  fireEvent.click(screen.getByRole("button", { name: "1행 1열" }));
  fireEvent.click(within(sheet()).getAllByRole("button", { name: "저장" })[0]!);
  expect(within(sheet()).getByRole("img", { name: "프리셋 LED" })).toBeTruthy();
  fireEvent.click(within(sheet()).getAllByRole("button", { name: "저장" })[1]!);
  await settle();
  const saved = (await fake.api.getSnapshot()).usages.find(
    (u) => u.purpose?.includes("통계") || u.name.includes("통계"),
  );
  expect(saved?.led?.frames[0]?.px[0]).toBe(1);
});

it("저장한 프리셋의 LED를 고치면 saveUsage로 저장되고 판이 오른다", async () => {
  const fake = await open("/presets?open=u1");
  const before = await usage(fake, "u1");
  press("프리셋 LED 고치기");
  fireEvent.click(screen.getByRole("button", { name: "1행 1열" }));
  fireEvent.click(within(sheet()).getAllByRole("button", { name: "저장" })[0]!);
  await settle();
  const after = await usage(fake, "u1");
  expect(after.version).toBe(before.version + 1);
  expect(after.led?.frames[0]?.px[0]).toBe(1);
});

it("'기본으로 되돌리기'면 led가 사라진다", async () => {
  const fake = await open("/presets?open=u1");
  const before = await usage(fake, "u1");
  press("프리셋 LED 고치기");
  fireEvent.click(screen.getByRole("button", { name: "1행 1열" }));
  fireEvent.click(within(sheet()).getAllByRole("button", { name: "저장" })[0]!);
  await settle();
  expect((await usage(fake, "u1")).led).toBeTruthy();
  press("기본으로 되돌리기");
  await settle();
  const after = await usage(fake, "u1");
  expect(after.led).toBeUndefined();
  expect(after.version).toBe(before.version + 2);
});
