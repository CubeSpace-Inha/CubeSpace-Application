// @vitest-environment node
import { expect, test } from "vitest";
import { coreArgs } from "../src/main/coreClient";

test("core는 --pad 없이 뜨고, 개발 실행만 --dev-seed를 받는다", () => {
  const dev = coreArgs("/repo/apps/client", { dataDir: "/d", devSeed: true });
  expect(dev).not.toContain("--pad");
  expect(dev.slice(1, 4)).toEqual(["--data", "/d", "--dev-seed"]);
  expect(coreArgs("/repo/apps/client", { dataDir: "/d", devSeed: false })).not.toContain("--dev-seed");
});

const R = "/repo/apps/client";
const MAC = "/repo/drivers/mac-driver/bin/MacDriver";
const opts = { dataDir: "/d", devSeed: false };

test("darwin이고 Mac 창 프로그램이 있으면 --win으로 넘기고, 없으면 넘기지 않는다", () => {
  expect(coreArgs(R, opts, { platform: "darwin", exists: (p) => p === MAC }).slice(-2)).toEqual(["--win", MAC]);
  expect(coreArgs(R, opts, { platform: "darwin", exists: () => false })).not.toContain("--win");
});

test("win32는 WinDriver.exe(Release 먼저)만 본다", () => {
  const rel = "/repo/drivers/win-driver/bin/Release/net8.0-windows/WinDriver.exe";
  const dbg = "/repo/drivers/win-driver/bin/Debug/net8.0-windows/WinDriver.exe";
  expect(coreArgs(R, opts, { platform: "win32", exists: () => true }).slice(-2)).toEqual(["--win", rel]);
  expect(coreArgs(R, opts, { platform: "win32", exists: (p) => p === dbg }).slice(-2)).toEqual(["--win", dbg]);
  expect(coreArgs(R, opts, { platform: "win32", exists: (p) => p === MAC })).not.toContain("--win");
  expect(coreArgs(R, opts, { platform: "darwin", exists: (p) => p === rel })).not.toContain("--win");
});
