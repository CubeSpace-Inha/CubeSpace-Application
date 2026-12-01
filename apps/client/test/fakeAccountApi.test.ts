import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

// 가짜 API의 계정: 연결하면 기다림 → 2.4초 뒤 plus로 연결됨. 화면에는 빈 글을 준다(주소는 앱 main이 연다)
const account = (t: ReturnType<typeof createFakeApi>) => t.api.getSnapshot().then((s) => s.account);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("연결하면 wait이고 2.4초 뒤 plus로 on", async () => {
  const t = createFakeApi(FIXTURES.noAccount!);
  expect(await t.api.connectAccount()).toBe("");
  expect(await account(t)).toEqual({ state: "wait", plan: null });
  await vi.advanceTimersByTimeAsync(2_399);
  expect(await account(t)).toEqual({ state: "wait", plan: null });
  await vi.advanceTimersByTimeAsync(1);
  expect(await account(t)).toEqual({ state: "on", plan: "plus" });
});

it("기다리는 중 끊으면 off이고 뒤늦게 on이 되지 않는다. 연결됐을 때 끊어도 off", async () => {
  const t = createFakeApi(FIXTURES.noAccount!);
  await t.api.connectAccount();
  await t.api.disconnectAccount();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(await account(t)).toEqual({ state: "off", plan: null });

  const on = createFakeApi();
  await on.api.disconnectAccount();
  expect(await account(on)).toEqual({ state: "off", plan: null });
});

it("Codex가 없으면 연결을 거절한다", async () => {
  const t = createFakeApi(FIXTURES.noCodex!);
  await expect(t.api.connectAccount()).rejects.toThrow("이 PC에 Codex가 없어요");
  expect(await account(t)).toEqual({ state: "none", plan: null });
});
