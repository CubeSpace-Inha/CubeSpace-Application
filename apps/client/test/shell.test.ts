// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import type { ApiMethod } from "@cubespace/protocol";
import type { CoreClient } from "../src/main/coreClient";

// 시스템 브라우저 열기와 ipc 등록을 적어 두는 가짜 electron
const opened: string[] = [];
const openedPaths: string[] = [];
const shownPaths: string[] = [];
let openPathError = "";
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
    openPath: (path: string) => {
      openedPaths.push(path);
      return Promise.resolve(openPathError);
    },
    showItemInFolder: (path: string) => void shownPaths.push(path),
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
// 열기 직전 다시 보는 파일 종류. 없는 경로는 보통 파일로 본다
const kinds: Record<string, "link" | "dir"> = {};
vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof import("node:fs/promises")>();
  const lstat = (path: string) =>
    Promise.resolve({ isFile: () => !kinds[path], isSymbolicLink: () => kinds[path] === "link" });
  return { ...fs, default: { ...fs, lstat }, lstat };
});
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
  openedPaths.length = 0;
  shownPaths.length = 0;
  for (const k of Object.keys(kinds)) delete kinds[k];
  openPathError = "";
  failOpen = false;
});

// registerShell에 넘기는 core 연결 대역. 작업 파일 검사(resolveAiFile)만 답한다
function fakeCore(resolve: (runId: unknown, path: unknown) => Promise<unknown> = () => Promise.reject(new Error("x"))) {
  const calls: [ApiMethod, unknown[]][] = [];
  return {
    calls,
    call: (method: ApiMethod, args: unknown[]) => {
      calls.push([method, args]);
      return resolve(args[0], args[1]);
    },
  };
}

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
  registerShell(() => fakeMain().w as never, fakeCore());
  dialogArgs.length = 0;
  picked = { canceled: false, filePaths: ["/Users/me/a", "/Users/me/b"] };
  expect(await invoke("shell:pickFolder")).toBe("/Users/me/a");
  expect(dialogArgs[0]![0]).toEqual({ asker: true });
  expect(dialogArgs[0]![1]).toEqual({ properties: ["openDirectory"] });
});

test("shell:pickFolder는 그만두면 null", async () => {
  registerShell(() => fakeMain().w as never, fakeCore());
  picked = { canceled: true, filePaths: [] };
  expect(await invoke("shell:pickFolder")).toBeNull();
});

test("shell:openMain은 화면이 듣기 전이면 보내지 않고 shell:ready가 오면 그 경로를 답으로 준다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never, fakeCore());
  open("/settings?group=ai");
  expect(m.calls).toEqual(["restore", "show", "focus"]);
  expect(ready(m.wc)).toBe("/settings?group=ai");
  expect(ready(m.wc)).toBeNull(); // 한 번만 준다
});

test("shell:openMain은 화면이 이미 듣고 있으면 바로 보낸다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never, fakeCore());
  expect(ready(m.wc)).toBeNull();
  open("/presets");
  expect(m.calls).toEqual(["restore", "show", "focus", "shell:go /presets"]);
});

test("듣기 전에 두 번 열면 마지막 경로만 한 번 전한다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never, fakeCore());
  open("/home");
  open("/presets");
  expect(ready(m.wc)).toBe("/presets");
  expect(ready(m.wc)).toBeNull();
  expect(m.calls.filter((c) => c.startsWith("shell:go"))).toEqual([]);
});

test("페이지가 다시 실리기 시작하면 다음 shell:ready까지 기다린다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never, fakeCore());
  ready(m.wc);
  m.load();
  open("/home");
  expect(m.calls.filter((c) => c.startsWith("shell:go"))).toEqual([]);
  expect(ready(m.wc)).toBe("/home");
});

test("shell:unready 뒤에도 듣기 전으로 돌아간다", () => {
  const m = fakeMain();
  registerShell(() => m.w as never, fakeCore());
  ready(m.wc);
  (handlers["shell:unready"] as (e: unknown) => unknown)({ sender: m.wc });
  open("/home");
  expect(m.calls.filter((c) => c.startsWith("shell:go"))).toEqual([]);
});

test("shell:openMain은 표 밖의 경로를 거절하고 창을 건드리지 않는다", async () => {
  const m = fakeMain();
  registerShell(() => m.w as never, fakeCore());
  for (const p of ["/windows", "/settings", "file:///x", 3, undefined])
    expect(() => invoke("shell:openMain", p)).toThrow();
  expect(m.calls).toEqual([]);
});

const setPlatform = (v: string) => Object.defineProperty(process, "platform", { value: v });

test("shell:openAccess는 darwin에서만 손쉬운 사용 화면 주소를 한 번 연다", async () => {
  registerShell(() => fakeMain().w as never, fakeCore());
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

test("http · https만 연다", async () => {
  registerShell(() => fakeMain().w as never, fakeCore());
  expect(await invoke("shell:openLink", "https://a.test/x")).toBe(true);
  expect(await invoke("shell:openLink", "http://b.test")).toBe(true);
  expect(await invoke("shell:openLink", "  HTTPS://c.test ")).toBe(true);
  for (const url of ["javascript:alert(1)", "file:///etc/passwd", "x-apple.systempreferences:a", "", 3, undefined])
    expect(await invoke("shell:openLink", url)).toBe(false);
  expect(opened).toEqual(["https://a.test/x", "http://b.test/", "https://c.test/"]);
});

test("작업 파일은 core가 준 경로로만 연다", async () => {
  const core = fakeCore((runId, path) =>
    runId === "r1" && path === "a.md"
      ? Promise.resolve({ path: "/real/work/a.md", reveal: false })
      : Promise.reject(new Error("작업 폴더 밖의 파일은 열 수 없어요")),
  );
  registerShell(() => fakeMain().w as never, core);
  await invoke("shell:openAiFile", "r1", "a.md");
  expect(openedPaths).toEqual(["/real/work/a.md"]);
  expect(core.calls).toEqual([["resolveAiFile", ["r1", "a.md"]]]);
  // core가 거절하면 아무것도 열지 않고 이유를 그대로 돌려준다
  await expect(invoke("shell:openAiFile", "r1", "../secret.md")).rejects.toThrow("작업 폴더 밖의 파일은 열 수 없어요");
  expect(openedPaths).toEqual(["/real/work/a.md"]);
  // OS가 열지 못하면 거절한다
  openPathError = "no app";
  await expect(invoke("shell:openAiFile", "r1", "a.md")).rejects.toThrow("파일을 열지 못했어요");
  expect(shownPaths).toEqual([]);
});

test("core가 reveal을 주면 열지 않고 폴더에서 그 파일을 보인다", async () => {
  registerShell(
    () => fakeMain().w as never,
    fakeCore(() => Promise.resolve({ path: "/real/work/r.docx", reveal: true })),
  );
  await invoke("shell:openAiFile", "r1", "r.docx");
  expect(shownPaths).toEqual(["/real/work/r.docx"]);
  expect(openedPaths).toEqual([]);
});

test("core 검사 뒤 링크 · 폴더로 바뀐 파일은 열지도 보이지도 않는다", async () => {
  let reveal = false;
  registerShell(
    () => fakeMain().w as never,
    fakeCore(() => Promise.resolve({ path: "/real/work/a.docx", reveal })),
  );
  for (const kind of ["link", "dir"] as const)
    for (const r of [false, true]) {
      kinds["/real/work/a.docx"] = kind;
      reveal = r;
      await expect(invoke("shell:openAiFile", "r1", "a.docx")).rejects.toThrow("파일이 바뀌었어요. 다시 열어 주세요");
    }
  expect(openedPaths).toEqual([]);
  expect(shownPaths).toEqual([]);
});
