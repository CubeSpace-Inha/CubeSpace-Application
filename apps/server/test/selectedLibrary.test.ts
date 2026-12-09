import { expect, it } from "vitest";
import { loadLibrary } from "../src/library";
import { selectLibrary } from "../src/selectedLibrary";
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
