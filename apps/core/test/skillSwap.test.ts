import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Library, LibSkill } from "@cubespace/protocol";
import { createSkills, skillHash, VERSIONS_FILE } from "../src/skills";
import { createStore } from "../src/store";

// Windows에서 폴더 안 파일이 열려 있으면 이름 바꾸기가 EPERM으로 실패한다. 그 경우를 흉내 낸다
const fail = vi.hoisted(() => ({ from: "" }));
vi.mock("node:fs", async (load) => {
  const fs = await load<typeof import("node:fs")>();
  return {
    ...fs,
    renameSync: (a: string, b: string) => {
      if (fail.from && a === fail.from) throw Object.assign(new Error("busy"), { code: "EPERM" });
      fs.renameSync(a, b);
    },
  };
});

const FILES = [{ path: "SKILL.md", text: "새 본문" }];
const item: LibSkill = {
  id: "t-swap",
  name: "swap",
  desc: "설명",
  repo: "o/r",
  commit: "abc",
  dir: "skills/swap",
  files: ["SKILL.md"],
  sha256: skillHash(FILES),
  access: "read",
  license: "MIT",
  version: 2,
};

let dir: string;
let home: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "swap-data-"));
  home = mkdtempSync(join(tmpdir(), "swap-home-"));
});
afterEach(() => {
  fail.from = "";
  rmSync(dir, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

it("옛 사본을 비키지 못하면 쓰던 사본과 판 기록을 그대로 둔다", async () => {
  const root = join(dir, "skills");
  const dest = join(root, item.id);
  mkdirSync(dest, { recursive: true });
  writeFileSync(join(dest, "SKILL.md"), "옛 본문");
  writeFileSync(join(root, VERSIONS_FILE), JSON.stringify({ [item.id]: 1 }));
  const lib: Library = { version: "t", frames: [], skills: [item] };
  const skills = createSkills({
    dataDir: dir,
    home,
    fetchText: () => Promise.resolve("새 본문"),
    store: createStore(),
    library: () => lib,
  });
  fail.from = dest;
  await skills.update();
  expect(readFileSync(join(dest, "SKILL.md"), "utf8")).toBe("옛 본문");
  expect(skills.installedVersion(item.id)).toBe(1);
  expect(existsSync(join(root, `.tmp-${item.id}`))).toBe(false);
});
