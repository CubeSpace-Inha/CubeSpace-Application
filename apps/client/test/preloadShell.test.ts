// @vitest-environment node
import { expect, test, vi } from "vitest";

// preload가 연 window.cubeShell과 ipc 호출 순서를 적어 두는 가짜 electron
const log: string[] = [];
const exposed: Record<string, { onGo(l: (p: string) => void): () => void }> = {};
let pending: string | null = null;
const onHandlers: Record<string, (...a: unknown[]) => void> = {};
vi.mock("electron", () => ({
  contextBridge: { exposeInMainWorld: (k: string, v: (typeof exposed)[string]) => (exposed[k] = v) },
  ipcRenderer: {
    on: (ch: string, fn: (...a: unknown[]) => void) => {
      log.push(`on ${ch}`);
      onHandlers[ch] = fn;
    },
    off: (ch: string) => log.push(`off ${ch}`),
    invoke: (ch: string, ...a: unknown[]) => {
      log.push(`invoke ${ch}${a.length ? ` ${JSON.stringify(a)}` : ""}`);
      if (ch === "shell:openAiFile" && a[1] === "bad.md")
        return Promise.reject(
          new Error("Error invoking remote method 'shell:openAiFile': Error: 파일을 찾을 수 없어요"),
        );
      return Promise.resolve(ch === "shell:ready" ? pending : undefined);
    },
  },
}));
await import("../src/preload/index");

test("onGo는 shell:go를 먼저 듣고 그 뒤에 shell:ready를 알린다", async () => {
  log.length = 0;
  const got: string[] = [];
  const off = exposed["cubeShell"].onGo((p: string) => got.push(p));
  expect(log).toEqual(["on shell:go", "invoke shell:ready"]);
  onHandlers["shell:go"]!({}, "/home");
  expect(got).toEqual(["/home"]);
  off();
});

test("ready 답으로 받은 밀린 경로를 듣는 쪽에 넘긴다", async () => {
  pending = "/settings?group=ai";
  const got: string[] = [];
  const off = exposed["cubeShell"].onGo((p: string) => got.push(p));
  await Promise.resolve();
  await Promise.resolve();
  expect(got).toEqual(["/settings?group=ai"]);
  off();
  pending = null;
});

test("듣는 쪽이 모두 빠졌을 때만 shell:unready를 알린다", () => {
  log.length = 0;
  const a = exposed["cubeShell"].onGo(() => {});
  const b = exposed["cubeShell"].onGo(() => {});
  log.length = 0;
  a();
  expect(log).toEqual(["off shell:go"]);
  b();
  expect(log).toEqual(["off shell:go", "off shell:go", "invoke shell:unready"]);
});

test("cubeShell에 openAccess가 있고 shell:openAccess를 부른다", async () => {
  log.length = 0;
  await (exposed["cubeShell"] as unknown as { openAccess(): Promise<void> }).openAccess();
  expect(log).toEqual(["invoke shell:openAccess"]);
});

test("openAiWindow는 슬롯을 shell:openAiWindow로 main에 보낸다", async () => {
  log.length = 0;
  await (exposed["cubeShell"] as unknown as { openAiWindow(slot: number): Promise<void> }).openAiWindow(1);
  expect(log).toEqual(["invoke shell:openAiWindow [1]"]);
});

test("openLink · openAiFile은 ipc로 main에 보내고 거절 이유는 main의 글만 넘긴다", async () => {
  type Shell = { openLink(url: string): Promise<boolean>; openAiFile(runId: string, path: string): Promise<void> };
  const shell = exposed["cubeShell"] as unknown as Shell;
  log.length = 0;
  await shell.openLink("https://a.test");
  await shell.openAiFile("r1", "a.md");
  expect(log).toEqual(['invoke shell:openLink ["https://a.test"]', 'invoke shell:openAiFile ["r1","a.md"]']);
  await expect(shell.openAiFile("r1", "bad.md")).rejects.toThrow(/^파일을 찾을 수 없어요$/);
});
