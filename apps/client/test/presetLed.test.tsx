import { pickWhite } from "./pickWhite";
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
// 편집기의 적용과 칸 머리의 저장은 이름이 달라야 한다(칠한 것을 머리 저장으로 잃지 않게)
const applyLed = () => fireEvent.click(within(sheet()).getByRole("button", { name: "LED 적용" }));
const saveSheet = () => fireEvent.click(within(sheet()).getByRole("button", { name: "확정" }));

// hold가 있으면 saveUsage는 release를 부를 때까지 끝나지 않는다
async function open(path: string, hold?: { release?: () => void; calls: number }, snap = FIXTURES.good!) {
  const fake = createFakeApi(snap);
  const api = hold
    ? {
        ...fake.api,
        saveUsage: (...a: Parameters<typeof fake.api.saveUsage>) => {
          hold.calls++;
          return new Promise<string>((res) => {
            hold.release = () => void fake.api.saveUsage(...a).then(res);
          });
        },
      }
    : fake.api;
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={api} />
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
  pickWhite();
  fireEvent.click(screen.getByRole("button", { name: "1행 1열" }));
  applyLed();
  expect(within(sheet()).getByRole("img", { name: "프리셋 LED" })).toBeTruthy();
  press("검토하기");
  await settle();
  saveSheet();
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
  pickWhite();
  fireEvent.click(screen.getByRole("button", { name: "1행 1열" }));
  applyLed();
  await settle();
  const after = await usage(fake, "u1");
  expect(after.version).toBe(before.version + 1);
  expect(after.led?.frames[0]?.px[0]).toBe(1);
});

it("'기본으로'면 led가 사라진다", async () => {
  const fake = await open("/presets?open=u1");
  const before = await usage(fake, "u1");
  press("프리셋 LED 고치기");
  pickWhite();
  fireEvent.click(screen.getByRole("button", { name: "1행 1열" }));
  applyLed();
  await settle();
  expect((await usage(fake, "u1")).led).toBeTruthy();
  press("기본으로");
  expect((await usage(fake, "u1")).led).toBeTruthy();
  applyLed();
  await settle();
  const after = await usage(fake, "u1");
  expect(after.led).toBeUndefined();
  expect(after.version).toBe(before.version + 2);
});

it("저장한 프리셋의 LED를 저장하는 동안은 단추가 잠기고 두 번째 저장이 나가지 않는다", async () => {
  const hold = { calls: 0 } as { release?: () => void; calls: number };
  await open("/presets?open=u1", hold);
  press("프리셋 LED 고치기");
  pickWhite();
  fireEvent.click(screen.getByRole("button", { name: "1행 1열" }));
  applyLed();
  await settle();
  expect(hold.calls).toBe(1);
  const b = within(sheet()).getByRole<HTMLButtonElement>("button", { name: "프리셋 LED 고치기" });
  expect(b.disabled).toBe(true);
  expect(within(sheet()).queryByRole("button", { name: "기본으로" })).toBeNull();
  await act(async () => hold.release!());
  await settle();
  expect(within(sheet()).getByRole<HTMLButtonElement>("button", { name: "프리셋 LED 고치기" }).disabled).toBe(false);
});

it("초안을 저장하는 동안은 LED 단추가 잠긴다", async () => {
  const hold = { calls: 0 } as { release?: () => void; calls: number };
  await open("/presets", hold);
  press("새 프리셋");
  fireEvent.change(screen.getByRole("textbox", { name: "용도" }), { target: { value: "파이썬으로 통계 내기" } });
  press("보내기");
  await settle();
  for (let i = 0; i < 5; i++) await tick(750);
  saveSheet();
  await settle();
  expect(within(sheet()).getByRole<HTMLButtonElement>("button", { name: "프리셋 LED 고치기" }).disabled).toBe(true);
});

it("이 프리셋을 지금 세팅으로 둔 AI 모드 큐브의 장면 0 올리기가 실패하면 칸 머리에 알린다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  const b = snap.cubes.find((c) => c.name === "B")!; // AI 모드, 지금 세팅 u1
  snap.ledSync = [{ cubeId: b.mac4, scene: 0, state: "failed", code: 3 }];
  await open("/presets?open=u1", undefined, snap);
  expect(within(sheet()).getByRole("status").textContent).toBe("큐브 B 올리기 실패");
  cleanup();
  await open("/presets?open=u2", undefined, snap); // 다른 프리셋에는 없다
  expect(within(sheet()).queryByRole("status")).toBeNull();
});
