// @vitest-environment node
import { join } from "node:path";
import { expect, test } from "vitest";
import { coreArgs, corePipeTag } from "../src/main/coreClient";

test("core는 --pad 없이 뜨고, 개발 실행만 --dev-seed를 받는다", () => {
  const dev = coreArgs("/repo/apps/client", { dataDir: "/d", devSeed: true });
  expect(dev).not.toContain("--pad");
  expect(dev.slice(1, 4)).toEqual(["--data", "/d", "--dev-seed"]);
  expect(coreArgs("/repo/apps/client", { dataDir: "/d", devSeed: false })).not.toContain("--dev-seed");
});

const R = "/repo/apps/client";
const MAC = join("/repo", "drivers/mac-driver/bin/MacDriver");
const opts = { dataDir: "/d", devSeed: false };

test("darwin이고 Mac 창 프로그램이 있으면 --win으로 넘기고, 없으면 넘기지 않는다", () => {
  expect(coreArgs(R, opts, { platform: "darwin", exists: (p) => p === MAC }).slice(-2)).toEqual(["--win", MAC]);
  expect(coreArgs(R, opts, { platform: "darwin", exists: () => false })).not.toContain("--win");
});

test("win32는 WinDriver.exe(Release 먼저)만 본다", () => {
  const rel = join("/repo", "drivers/win-driver/bin/Release/net8.0-windows/WinDriver.exe");
  const dbg = join("/repo", "drivers/win-driver/bin/Debug/net8.0-windows/WinDriver.exe");
  expect(coreArgs(R, opts, { platform: "win32", exists: () => true }).slice(-2)).toEqual(["--win", rel]);
  expect(coreArgs(R, opts, { platform: "win32", exists: (p) => p === dbg }).slice(-2)).toEqual(["--win", dbg]);
  expect(coreArgs(R, opts, { platform: "win32", exists: (p) => p === MAC })).not.toContain("--win");
  expect(coreArgs(R, opts, { platform: "darwin", exists: (p) => p === rel })).not.toContain("--win");
});

test.each([
  ["darwin", "MacDriver"],
  ["win32", "win/WinDriver.exe"],
] as const)(
  "설치본(%s)은 같은 resources의 core · 실물 패드 · 창 드라이버 · API 설정을 사용한다",
  (platform, driver) => {
    const resourcesPath = "/Application Support/Resources";
    const assets = join(resourcesPath, "cubespace");
    const args = coreArgs(R, { ...opts, devSeed: true, resourcesPath }, { platform, exists: () => true });
    expect(args[0]).toBe(join(assets, "core.cjs"));
    expect(args).not.toContain("--dev-seed");
    expect(args.slice(args.indexOf("--win"), args.indexOf("--win") + 2)).toEqual(["--win", join(assets, driver)]);
    expect(args.slice(args.indexOf("--pad"), args.indexOf("--pad") + 2)).toEqual([
      "--pad",
      join(assets, "pad/main.cjs"),
    ]);
    expect(args.slice(args.indexOf("--cloud-config"), args.indexOf("--cloud-config") + 2)).toEqual([
      "--cloud-config",
      join(assets, "cloud-url.txt"),
    ]);
  },
);

test("설치본 pipe는 데이터 폴더별로 안정적이고 개발 pipe와 분리된다", () => {
  const packaged = { ...opts, resourcesPath: "/res" };
  const tag = corePipeTag(packaged);
  expect(tag).toMatch(/^[a-f0-9]{12}$/);
  expect(corePipeTag({ ...packaged, resourcesPath: "/updated" })).toBe(tag);
  expect(corePipeTag({ ...packaged, dataDir: "/other" })).not.toBe(tag);
  expect(corePipeTag(opts)).toBe(process.env.CUBESPACE_PIPE_TAG);
});
