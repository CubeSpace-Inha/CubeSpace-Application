import { expect, test, vi } from "vitest";

// main.ts는 불러오면 앱을 띄우므로 electron을 끝나지 않는 가짜로 바꾼다
vi.mock("electron", () => ({
  app: { whenReady: () => new Promise(() => {}), on: () => {} },
  BrowserWindow: class {},
  ipcMain: {},
}));
const { fakeWinDefault } = await import("../src/main");

test.each([
  ["win32", false, false],
  ["darwin", true, false],
  ["darwin", false, true],
  ["linux", false, true],
] as const)("fakeWinDefault(%s, 빌드됨 %s) = %s", (platform, built, want) => {
  expect(fakeWinDefault(platform, built)).toBe(want);
});
