import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { OK } from "../src/renderer/dev/fixtures";
import { AiConvList } from "../src/renderer/screens/ai/AiConvList";

beforeEach(() => vi.useRealTimers());
afterEach(cleanup);

const list = (fake: ReturnType<typeof createFakeApi>, current: string | null = null) => (
  <AiConvList
    api={fake.api}
    current={current}
    refresh=""
    running={false}
    overlay={false}
    onPick={() => {}}
    onNew={() => {}}
    onCollapse={() => {}}
  />
);

it("대화가 많으면 20개씩 읽고 더 보기로 다음 쪽을 잇는다", async () => {
  const fake = createFakeApi(structuredClone(OK));
  let t = Date.now();
  const clock = vi.spyOn(Date, "now").mockImplementation(() => (t += 1000)); // 시각이 겹치면 목록 순서가 정해지지 않는다
  for (let i = 0; i < 21; i++) {
    await fake.api.startAi(1, "실행 " + i);
    await fake.api.stopAi(1);
    await fake.api.openAiConversation(1, null);
  }
  clock.mockRestore();
  render(list(fake));
  expect(await screen.findByRole("button", { name: /^실행 20\s*큐브/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^실행 0\s*큐브/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "더 보기" }));
  expect(await screen.findByRole("button", { name: /^실행 0\s*큐브/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "더 보기" })).toBeNull();
});

it("진행 중 대화가 목록에 있으면 3초마다 다시 읽는다", async () => {
  const fake = createFakeApi(structuredClone(OK));
  await fake.api.startAi(1, "도는 중");
  const read = vi.spyOn(fake.api, "listAiConversations");
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(list(fake));
  await screen.findByRole("button", { name: /^도는 중\s*큐브/ });
  const first = read.mock.calls.length;
  await act(() => vi.advanceTimersByTimeAsync(3100));
  expect(read.mock.calls.length).toBeGreaterThan(first);
});

it("진행 중 대화가 있으면 한 번 읽기에 실패해도 3초마다 계속 다시 읽는다", async () => {
  const fake = createFakeApi(structuredClone(OK));
  await fake.api.startAi(1, "도는 중");
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(list(fake));
  await screen.findByRole("button", { name: /^도는 중\s*큐브/ });
  const read = vi.spyOn(fake.api, "listAiConversations").mockRejectedValueOnce(new Error("잠깐 끊김"));
  await act(() => vi.advanceTimersByTimeAsync(3100));
  expect(read).toHaveBeenCalledTimes(1);
  await act(() => vi.advanceTimersByTimeAsync(3100));
  expect(read).toHaveBeenCalledTimes(2);
  expect(await screen.findByRole("button", { name: /^도는 중\s*큐브/ })).toBeTruthy();
});

it("묶음 이름으로 오늘의 대화를 나눈다", async () => {
  const fake = createFakeApi(structuredClone(OK));
  await fake.api.startAi(1, "오늘 한 일");
  await fake.api.stopAi(1);
  render(list(fake));
  await screen.findByRole("button", { name: /^오늘 한 일\s*큐브/ });
  expect(screen.getByText("오늘")).toBeTruthy();
});
