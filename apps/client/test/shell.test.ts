// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import type { ApiMethod } from "@cubespace/protocol";
import type { CoreClient } from "../src/main/coreClient";

// 시스템 브라우저 열기와 ipc 등록을 적어 두는 가짜 electron
const opened: string[] = [];
let failOpen = false;
let handle: ((e: unknown, method: ApiMethod, args: unknown[]) => Promise<unknown>) | undefined;
vi.mock("electron", () => ({
  shell: {
    openExternal: (url: string) => {
      opened.push(url);
      return failOpen ? Promise.reject(new Error("no browser")) : Promise.resolve();
    },
  },
  ipcMain: { handle: (_channel: string, fn: typeof handle) => (handle = fn) },
  BrowserWindow: { getAllWindows: () => [] },
}));
const { openLogin } = await import("../src/main/shell");
const { relay } = await import("../src/main/ipc");

// connectAccount에 answer로 답하고, 그 밖의 호출에는 메서드 이름을 돌려주는 가짜 core
function relayTo(answer: string) {
  const calls: [ApiMethod, unknown[]][] = [];
  const core = {
    call: (method: ApiMethod, args: unknown[]) => {
      calls.push([method, args]);
      return Promise.resolve(
        method === "connectAccount" ? answer : method === "disconnectAccount" ? undefined : method,
      );
    },
    onSnapshot: () => () => {},
    shutdown() {},
  };
  relay(core as CoreClient);
  return { calls, call: (method: ApiMethod, args: unknown[] = []) => handle!({}, method, args) };
}

beforeEach(() => {
  opened.length = 0;
  failOpen = false;
});

test("openLogin은 https 주소만 시스템 브라우저로 연다", async () => {
  expect(await openLogin("https://a.test")).toBe(true);
  expect(opened).toEqual(["https://a.test/"]);
  for (const url of ["file:///x", "javascript:1", "http://a.test", ""]) expect(await openLogin(url)).toBe(false);
  expect(opened).toEqual(["https://a.test/"]);
});

test("openLogin은 앞뒤 공백을 걷어 낸 주소(href)를 연다", async () => {
  expect(await openLogin("  https://a.test/x y \n")).toBe(true);
  expect(opened).toEqual(["https://a.test/x%20y"]);
});

test("openLogin은 브라우저가 열리지 않으면 false", async () => {
  failOpen = true;
  expect(await openLogin("https://a.test")).toBe(false);
});

test("connectAccount의 주소는 main이 열고 화면에는 빈 글을 넘긴다", async () => {
  const t = relayTo("https://example.test/login");
  expect(await t.call("connectAccount")).toBe("");
  expect(opened).toEqual(["https://example.test/login"]);
  expect(t.calls).toEqual([["connectAccount", []]]);
});

test("주소를 열지 못하면 거절하고 core에는 disconnectAccount를 보낸다", async () => {
  for (const [answer, fail] of [
    ["http://example.test/login", false],
    ["https://example.test/login", true],
  ] as const) {
    failOpen = fail;
    const t = relayTo(answer);
    await expect(t.call("connectAccount")).rejects.toThrow("브라우저를 열지 못했어요");
    expect(t.calls).toEqual([
      ["connectAccount", []],
      ["disconnectAccount", []],
    ]);
  }
});

test("다른 호출은 core의 답을 그대로 넘긴다", async () => {
  const t = relayTo("https://example.test/login");
  expect(await t.call("getSnapshot")).toBe("getSnapshot");
  expect(await t.call("setMonitor", [2])).toBe("setMonitor");
  expect(t.calls).toEqual([
    ["getSnapshot", []],
    ["setMonitor", [2]],
  ]);
  expect(opened).toEqual([]);
});
