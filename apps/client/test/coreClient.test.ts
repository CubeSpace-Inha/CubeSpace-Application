// @vitest-environment node
import { expect, test, vi } from "vitest";
import type { Snapshot } from "@cubespace/protocol";
import { OK } from "../src/renderer/dev/fixtures";

// 계정 칸과 모니터 작업 영역이 없는 옛 core의 스냅샷
const old = (): Partial<Snapshot> => {
  const s: Partial<Snapshot> = structuredClone(OK);
  delete s.account;
  delete (s.monitor as Partial<Snapshot["monitor"]>).work;
  return s;
};

// 소켓 대신 붙자마자 쓸 수 있는 가짜 연결. 받은 메시지 함수를 시험이 부른다
let receive: ((e: { type: string; payload: unknown }) => void) | undefined;
vi.mock("@cubespace/protocol/pipe", () => ({
  pipePath: () => "core-test",
  connect: () =>
    Promise.resolve({
      send() {},
      onMessage: (fn: typeof receive) => (receive = fn),
      onClose() {},
      request: () => Promise.resolve(old()),
    }),
}));
const { createCoreClient } = await import("../src/main/coreClient");

test("옛 core의 스냅샷에 계정이 없으면 연결 안 됨을, 모니터 작업 영역이 없으면 null을 채워 넘긴다", async () => {
  const core = createCoreClient("/app", { dataDir: "/d", devSeed: false }, () => {});
  await vi.waitFor(() => expect(receive).toBeDefined());
  const got: Snapshot[] = [];
  core.onSnapshot((s) => got.push(s));
  receive!({ type: "snapshot", payload: old() });
  receive!({ type: "snapshot", payload: OK });
  expect(got.map((s) => s.account)).toEqual([
    { state: "off", plan: null },
    { state: "on", plan: "plus" },
  ]);
  expect(got.map((s) => s.monitor)).toEqual([
    { no: 1, count: 2, work: null },
    { no: 1, count: 2, work: [0, 0, 1920, 1040] },
  ]);
  const got2 = (await core.call("getSnapshot", [])) as Snapshot;
  expect(got2.account).toEqual({ state: "off", plan: null });
  expect(got2.monitor.work).toBeNull();
});
