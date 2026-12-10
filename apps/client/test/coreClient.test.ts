// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import type { AiRun, Snapshot } from "@cubespace/protocol";
import { FIXTURES, OK } from "../src/renderer/dev/fixtures";

// 계정 칸 · 모니터 작업 영역 · 작업 폴더가 없는 옛 core의 스냅샷
const old = (): Partial<Snapshot> => {
  const s: Partial<Snapshot> = structuredClone(OK);
  delete s.account;
  delete (s as Partial<Snapshot>).winIssue;
  delete s.led;
  delete s.ledSync;
  delete (s.monitor as Partial<Snapshot["monitor"]>).work;
  delete (s.settings!.prefs as Partial<Snapshot["settings"]["prefs"]>).workDir;
  return s;
};

// 소켓 대신 붙자마자 쓸 수 있는 가짜 연결. 받은 메시지 함수 · 닫힘 함수를 시험이 부른다
const sent = vi.fn();
let receive: ((e: { type: string; payload: unknown }) => void) | undefined;
let close: (() => void) | undefined;
let refuse = false; // true면 연결이 거절된다(core가 없을 때)
vi.mock("@cubespace/protocol/pipe", () => ({
  pipePath: () => "core-test",
  connect: () =>
    refuse
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve({
          send: sent,
          onMessage: (fn: typeof receive) => (receive = fn),
          onClose: (fn: typeof close) => (close = fn),
          request: () => Promise.resolve(old()),
        }),
}));
beforeEach(() => {
  refuse = false;
  receive = undefined;
  close = undefined;
  sent.mockClear();
});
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
  expect(got2.settings.prefs.workDir).toBe("");
  expect(got.map((s) => s.winIssue)).toEqual([null, null]);
  expect(got2.winIssue).toBeNull();
});

test("led · ledSync가 없는 옛 core snapshot은 기본값으로 채운다", async () => {
  const core = createCoreClient("/app", { dataDir: "/d", devSeed: false }, () => {});
  await vi.waitFor(() => expect(receive).toBeDefined());
  const got: Snapshot[] = [];
  core.onSnapshot((s) => got.push(s));
  receive!({ type: "snapshot", payload: old() });
  expect(got[0]!.led).toEqual({ scenes: {}, apps: {} });
  expect(got[0]!.ledSync).toEqual([]);
  const got2 = (await core.call("getSnapshot", [])) as Snapshot;
  expect(got2.led).toEqual({ scenes: {}, apps: {} });
  expect(got2.ledSync).toEqual([]);
});

test("작업 폴더가 없으면 빈 글을 채우고, 이 화면이 읽는 칸(과정 · 흐름 · 작업 폴더)이 빠진 AI 작업은 버린다", async () => {
  const core = createCoreClient("/app", { dataDir: "/d", devSeed: false }, () => {});
  await vi.waitFor(() => expect(receive).toBeDefined());
  const got: Snapshot[] = [];
  core.onSnapshot((s) => got.push(s));
  const s = structuredClone(FIXTURES.aiRun!);
  delete (s.settings.prefs as Partial<Snapshot["settings"]["prefs"]>).workDir;
  const full = s.cubes[1]!.ai!;
  const lacking = (drop: keyof AiRun): AiRun => {
    const a: Partial<AiRun> = structuredClone(full);
    delete a[drop];
    return a as AiRun;
  };
  s.cubes[1]!.ai = lacking("workDir");
  s.cubes[3]!.ai = lacking("stages");
  s.cubes[4]!.ai = lacking("flow");
  s.cubes[5]!.ai = { ...structuredClone(full), workDir: "/Users/me/cube-space" };
  receive!({ type: "snapshot", payload: s });
  const now = got.at(-1)!;
  expect(now.settings.prefs).toEqual({ ...FIXTURES.aiRun!.settings.prefs, workDir: "" });
  expect(now.cubes.map((c) => !!c.ai)).toEqual([false, false, false, false, false, true]);
  expect(now.cubes[5]!.ai).toEqual(s.cubes[5]!.ai);
  expect(now.cubes[1]).toMatchObject({ name: "B", mode: "ai", settings: FIXTURES.aiRun!.cubes[1]!.settings });
  // 다 갖춘 스냅샷은 그대로 넘긴다
  receive!({ type: "snapshot", payload: FIXTURES.aiRun });
  expect(got.at(-1)).toEqual(FIXTURES.aiRun);
});

test("core 연결이 끊기면 onDown 함수를 부른다(끊은 함수는 부르지 않는다)", async () => {
  close = undefined;
  const core = createCoreClient("/app", { dataDir: "/d", devSeed: false }, () => {});
  await vi.waitFor(() => expect(close).toBeDefined());
  const down = vi.fn();
  const gone = vi.fn();
  core.onDown(down);
  core.onDown(gone)();
  core.shutdown(); // 다시 붙기를 멈춘다(시험이 끝난 뒤 붙지 않게)
  close!();
  expect(down).toHaveBeenCalledTimes(1);
  expect(gone).not.toHaveBeenCalled();
});

test("연결 중 종료해도 연결이 열린 뒤 core에 종료를 전달한다", async () => {
  const client = createCoreClient("/app", { dataDir: "/d", devSeed: false }, () => {});
  const stopping = client.shutdown();
  await vi.waitFor(() => expect(sent).toHaveBeenCalledWith("shutdown", {}));
  close?.();
  await stopping;
});

test("설치 시작은 이전 core에 붙어서 계속 사용하기 전에 종료를 요청한다", async () => {
  const client = createCoreClient("/app", { dataDir: "/d", devSeed: false, replaceRunning: true }, () => {});
  await vi.waitFor(() => expect(sent).toHaveBeenCalledWith("shutdown", {}));
  expect(sent).not.toHaveBeenCalledWith("hello", expect.anything());
  const stopping = client.shutdown();
  close?.();
  await stopping;
});

test("처음부터 core에 붙지 못하면 끊김을 알려 위젯이 확인 중에 머물지 않는다", async () => {
  refuse = true;
  const down = vi.fn();
  const core = createCoreClient("/app", { dataDir: "/d", devSeed: false }, () => {});
  core.onDown(down);
  await vi.waitFor(() => expect(down).toHaveBeenCalled());
  await core.shutdown();
});
