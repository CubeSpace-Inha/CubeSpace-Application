// @vitest-environment node
import { expect, test } from "vitest";
import { coreArgs } from "../src/main/coreClient";

test("core는 --pad 없이 뜨고, 개발 실행만 --dev-seed를 받는다", () => {
  const dev = coreArgs("/repo/apps/client", { dataDir: "/d", devSeed: true });
  expect(dev).not.toContain("--pad");
  expect(dev.slice(1, 4)).toEqual(["--data", "/d", "--dev-seed"]);
  expect(coreArgs("/repo/apps/client", { dataDir: "/d", devSeed: false })).not.toContain("--dev-seed");
});
