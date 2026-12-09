// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import type { ApiMethod } from "@cubespace/protocol";
import type { CoreClient } from "../src/main/coreClient";

// 시스템 브라우저 열기와 ipc 등록을 적어 두는 가짜 electron
const opened: string[] = [];
let failOpen = false;
const handlers: Record<string, (e: unknown, ...a: never[]) => unknown> = {};
const handle = (e: unknown, method: ApiMethod, args: unknown[]) =>
  (handlers["core:call"] as (e: unknown, m: ApiMethod, a: unknown[]) => Promise<unknown>)(e, method, args);
let picked: { canceled: boolean; filePaths: string[] } = { canceled: false, filePaths: [] };
const dialogArgs: unknown[][] = [];
vi.mock("electron", () => ({
  shell: {
    openExternal: (url: string) => {
      opened.push(url);
      return failOpen ? Promise.reject(new Error("no browser")) : Promise.resolve();
    },
  },
  ipcMain: { handle: (channel: string, fn: (typeof handlers)[string]) => (handlers[channel] = fn) },
  BrowserWindow: { getAllWindows: () => [], fromWebContents: (wc: unknown) => (wc ? { asker: true } : null) },
  dialog: {
    showOpenDialog: (...a: unknown[]) => {
      dialogArgs.push(a);
      return Promise.resolve(picked);
    },
  },
}));
const { openLogin } = await import("../src/main/shell");
const { relay } = await import("../src/main/ipc");
const { registerShell } = await import("../src/main/shell");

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
    onDown: () => () => {},
    shutdown: () => Promise.resolve(),
  };
  relay(core as CoreClient);
  return { calls, call: (method: ApiMethod, args: unknown[] = []) => handle({}, method, args) };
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

// 본 창 대역: 부른 일과 보낸 소식을 적는다. load()는 페이지가 다시 실리기 시작한 것
function fakeMain() {
  const calls: string[] = [];
  const on: Record<string, () => void> = {};
  const wc = {
    on: (ev: string, fn: () => void) => (on[ev] = fn),
    send: (channel: string, path: string) => calls.push(`${channel} ${path}`),
  };
  const w = {
    isMinimized: () => true,
    restore: () => calls.push("restore"),
    show: () => calls.push("show"),
    focus: () => calls.push("focus"),
    webContents: wc,
  };
  return { w, wc, calls, load: () => on["did-start-loading"]!() };
}
const invoke = (channel: string, ...a: unknown[]) =>
  (handlers[channel] as (...x: unknown[]) => unknown)({ sender: {} }, ...a);
const ready = (wc: unknown) => (handlers["shell:ready"] as (e: unknown) => unknown)({ sender: wc });
const open = (path: unknown) => (handlers["shell:openMain"] as (e: unknown, p: unknown) => unknown)({}, path);

test("shell:pickFolder는 그 창을 부모로 폴더 고르기를 열고 첫 경로를 돌려준다", async () => {
  registerShell(() => fakeMain().w as never);
  dialogArgs.length = 0;
  picked = { canceled: false, filePaths: ["/Users/me/a", "/Users/me/b"] };
  expect(await invoke("shell:pickFolder")).toBe("/Users/me/a");
  expect(dialogArgs[0]![0]).toEqual({ asker: true });
  expect(dialogArgs[0]![1]).toEqual({ properties: ["openDirectory"] });
});

test("shell:pickFolder는 그만두면 null", async () => {
  registerShell(() => fakeMain().w as never);
  picked = { canceled: true, filePaths: [] };
  expect(await invoke("shell:pickFolder")).toBeNull();
});

test("shell:openMain은 화면이 듣기 전이면 보내지 않고 shell:ready가 오면 그 경로를 답으로 준다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never);
  open("/settings?group=ai");
  expect(m.calls).toEqual(["restore", "show", "focus"]);
  expect(ready(m.wc)).toBe("/settings?group=ai");
  expect(ready(m.wc)).toBeNull(); // 한 번만 준다
});

test("shell:openMain은 화면이 이미 듣고 있으면 바로 보낸다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never);
  expect(ready(m.wc)).toBeNull();
  open("/presets");
  expect(m.calls).toEqual(["restore", "show", "focus", "shell:go /presets"]);
});

test("듣기 전에 두 번 열면 마지막 경로만 한 번 전한다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never);
  open("/home");
  open("/presets");
  expect(ready(m.wc)).toBe("/presets");
  expect(ready(m.wc)).toBeNull();
  expect(m.calls.filter((c) => c.startsWith("shell:go"))).toEqual([]);
});

test("페이지가 다시 실리기 시작하면 다음 shell:ready까지 기다린다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never);
  ready(m.wc);
  m.load();
  open("/home");
  expect(m.calls.filter((c) => c.startsWith("shell:go"))).toEqual([]);
  expect(ready(m.wc)).toBe("/home");
});

test("shell:unready 뒤에도 듣기 전으로 돌아간다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never);
  ready(m.wc);
  (handlers["shell:unready"] as (e: unknown) => unknown)({ sender: m.wc });
  open("/home");
  expect(m.calls.filter((c) => c.startsWith("shell:go"))).toEqual([]);
});

test("shell:openMain은 표 밖의 경로를 거절하고 창을 건드리지 않는다", async () => {
  const m = fakeMain();
  registerShell(() => m.w as never);
  for (const p of ["/windows", "/settings", "file:///x", 3, undefined])
    expect(() => invoke("shell:openMain", p)).toThrow();
  expect(m.calls).toEqual([]);
});

const setPlatform = (v: string) => Object.defineProperty(process, "platform", { value: v });

test("shell:openAccess는 darwin에서만 손쉬운 사용 화면 주소를 한 번 연다", async () => {
  registerShell(() => fakeMain().w as never);
  const real = process.platform;
  try {
    setPlatform("win32");
    await invoke("shell:openAccess");
    expect(opened).toEqual([]);
    setPlatform("darwin");
    await invoke("shell:openAccess");
    expect(opened).toEqual(["x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"]);
  } finally {
    setPlatform(real);
  }
});
