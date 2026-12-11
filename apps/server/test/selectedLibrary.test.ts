import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { loadLibrary } from "../src/library";
import { loadSelectedLibrary, repoSelectionRows, selectLibrary } from "../src/selectedLibrary";
import { readLibraryFile } from "./helpers";

const base = loadLibrary(readLibraryFile("library.json"));
const [first, second] = base.skills;
const match = { id: first!.id, commit: first!.commit, sha256: first!.sha256 };

it("선정된 배포 판만 추천하고 원본 순서와 기존 프리셋 참조를 보존한다", () => {
  const library = selectLibrary(base, [match, { ...match, id: second!.id }, { ...match, id: "unknown" }]);
  expect(library.skills.filter((s) => !s.state)).toEqual([first]);
  expect(library.skills.map((s) => s.id)).toEqual(base.skills.map((s) => s.id));
  expect(selectLibrary(base, []).skills.every((s) => s.state === "hidden")).toBe(true);
  expect(selectLibrary(base, [{ ...match, commit: "changed" }]).skills[0]?.state).toBe("hidden");
  expect(selectLibrary(base, [{ ...match, sha256: "changed" }]).skills[0]?.state).toBe("hidden");
});

it("철회 또는 숨긴 스킬은 선정되어도 활성화하지 않는다", () => {
  for (const state of ["hidden", "revoked"] as const) {
    const lib = loadLibrary({ frames: base.frames, skills: [{ ...first, state }] });
    expect(selectLibrary(lib, [match]).skills[0]?.state).toBe(state);
  }
});

const noTables = { query: async () => ({ rows: [{ archive: false, selection: false, leds: false }] }) } as never;

it("표가 없으면 선정 파일에 있는 공개 항목만 공개하고 번들과 철회는 그대로 둔다", () => {
  const bundledSkill = { ...first!, id: "bundled" };
  const rel = (id: string, extra = {}) => ({ ...first!, id, ...extra });
  const releases = [rel("in"), rel("out"), rel("gone", { state: "revoked" })];
  const skills = [bundledSkill, ...releases];
  const out = selectLibrary(
    loadLibrary({ frames: base.frames, skills }),
    repoSelectionRows(skills, new Set(["bundled", "in", "gone"])),
  );
  const state = Object.fromEntries(out.skills.map((s) => [s.id, s.state]));
  expect(state).toEqual({ bundled: undefined, in: undefined, out: "hidden", gone: "revoked" });
});

it("표가 없을 때 실제 파일로는 선정된 공개 147개와 번들만 공개하고 보류 33개는 숨긴다", async () => {
  const bundled = readLibraryFile("library.json") as { skills: { id: string }[] };
  const releases = readLibraryFile("archive-releases.json") as { id: string }[];
  const selection = JSON.parse(
    readFileSync(new URL("../../../docs/skill-archive-selection.json", import.meta.url), "utf8"),
  );
  const review = JSON.parse(readFileSync(new URL("../library/skill-review.json", import.meta.url), "utf8")) as {
    id: string;
    model: unknown;
  }[];
  const selected = new Set<string>(selection.skills.map((s: { id: string }) => s.id));
  const released = new Set(releases.map((r) => r.id));
  const held = review.filter((r) => r.model && selected.has(r.id) && !released.has(r.id)).map((r) => r.id);
  expect(held).toHaveLength(33);

  const lib = await loadSelectedLibrary(noTables);
  const served = new Set(lib.skills.filter((s) => !s.state).map((s) => s.id));
  const releasedSelected = releases.filter((r) => selected.has(r.id));
  expect(releasedSelected).toHaveLength(147);
  expect(served).toEqual(new Set([...releasedSelected.map((r) => r.id), ...bundled.skills.map((s) => s.id)]));
  expect(held.some((id) => served.has(id))).toBe(false);
});
