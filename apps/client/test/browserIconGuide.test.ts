// @vitest-environment node
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { BrowserWindow } from "electron";
import { showBrowserIconGuide } from "../src/main/browserIconGuide";

const { ask, openFolder } = vi.hoisted(() => ({ ask: vi.fn(), openFolder: vi.fn() }));
vi.mock("electron", () => ({ dialog: { showMessageBox: ask }, shell: { openPath: openFolder } }));

let dir: string;
const win = {} as BrowserWindow;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "cube-browser-guide-"));
  ask.mockReset();
  openFolder.mockReset().mockResolvedValue("");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

test("첫 실행에 안내하고 건너뛰면 재실행 때 숨긴다. 위젯 메뉴에서는 같은 안내로 설치할 수 있다", async () => {
  ask.mockResolvedValueOnce({ response: 1 });
  await showBrowserIconGuide(win, dir, true);
  await showBrowserIconGuide(win, dir, true);
  expect(ask).toHaveBeenCalledTimes(1);
  expect(openFolder).not.toHaveBeenCalled();
  ask.mockResolvedValue({ response: 0 });
  await showBrowserIconGuide(win, dir, false);
  const detail = ask.mock.calls[2]![1].detail;
  for (const text of ["chrome://extensions", "edge://extensions", "개발자 모드", "browser-icons"]) {
    expect(detail).toContain(text);
  }
  const folder = join(dir, "browser-icons");
  expect(openFolder).toHaveBeenCalledWith(folder);
  for (const name of ["manifest.json", "worker.mjs", "tabs.mjs"]) {
    expect(await readFile(join(folder, name), "utf8")).toBe(
      await readFile(new URL("../../browser-icons/" + name, import.meta.url), "utf8"),
    );
  }
});

test("폴더를 열지 못하면 다음 실행에서 다시 시도할 수 있다", async () => {
  ask.mockResolvedValueOnce({ response: 0 }).mockResolvedValueOnce({ response: 1 });
  openFolder.mockResolvedValueOnce("cannot open folder");
  await expect(showBrowserIconGuide(win, dir, true)).rejects.toThrow("cannot open folder");
  await showBrowserIconGuide(win, dir, true);
  expect(ask).toHaveBeenCalledTimes(2);
});
