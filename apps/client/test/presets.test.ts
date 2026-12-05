import { expect, it } from "vitest";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { cubeList, isUsed, presetGroups } from "../src/renderer/model/presets";

const good = FIXTURES.good!;
const cube = (s: typeof good, n: string) => s.cubes.find((c) => c.name === n)!;
const row = (s: typeof good, name: string) => presetGroups(s).used.find((r) => r.u.name === name)!;
const names = (rows: { u: { name: string } }[]) => rows.map((r) => r.u.name);

it("어느 큐브든 전환 목록에 든 프리셋이 사용할 프리셋이다", () => {
  const g = presetGroups(good);
  expect(names(g.used).sort()).toEqual(["API 서버", "강의 슬라이드", "버그 고치기", "웹 앱 개발"]);
  expect(names(g.unused)).toEqual(["발표 자료"]);
  expect(isUsed(good, "u1")).toBe(true);
  expect(isUsed(good, "u4")).toBe(false);
});

it("줄마다 틀 이름, 담긴 큐브와 범위, 지금 줄인지를 싣는다", () => {
  expect(row(good, "웹 앱 개발").frame).toBe("개발 틀");
  expect(row(good, "강의 슬라이드").frame).toBe("강의자료 틀");
  expect(row(good, "웹 앱 개발").holders.map((h) => [h.cube.name, h.label, h.now])).toEqual([
    ["B", "기획만", true],
    ["F", "전체 과정", true],
  ]);
  expect(row(good, "버그 고치기").holders.map((h) => [h.cube.name, h.now])).toEqual([
    ["A", true],
    ["B", false],
  ]);
});

it("마지막 큐브에서 빼면 쓰지 않는 묶음으로 내려간다", () => {
  const s = structuredClone(good);
  cube(s, "E").settings = [];
  const g = presetGroups(s);
  expect(names(g.unused)).toEqual(["발표 자료", "API 서버"]);
  expect(names(g.used)).not.toContain("API 서버");
  expect(isUsed(s, "u5")).toBe(false);
});

it("큐브 등록을 해제하면 그 큐브에만 담겼던 프리셋이 내려간다", () => {
  const s = structuredClone(good);
  s.cubes = s.cubes.filter((c) => c.name !== "E");
  expect(names(presetGroups(s).unused)).toEqual(["발표 자료", "API 서버"]);
  expect(isUsed(s, "u5")).toBe(false);
});

it("사용할 프리셋을 지운 스냅샷에서는 두 묶음 어디에도 그 프리셋이 없다", () => {
  const s = structuredClone(good);
  s.usages = s.usages.filter((u) => u.id !== "u5");
  const g = presetGroups(s);
  expect([...names(g.used), ...names(g.unused)]).not.toContain("API 서버");
  expect(g.used.every((r) => r.holders.every((h) => h.cube.name !== "E"))).toBe(true);
  expect(cubeList(s, cube(s, "E"))).toEqual([]);
});

it("묶음 안은 최근에 저장한 것이 먼저다", () => {
  const g = presetGroups(good);
  expect(names(g.used)).toEqual(["웹 앱 개발", "강의 슬라이드", "버그 고치기", "API 서버"]);
  const s = structuredClone(good);
  s.usages.find((u) => u.id === "u3")!.savedAt = Date.UTC(2026, 10, 30);
  expect(names(presetGroups(s).used)[0]).toBe("버그 고치기");
});

it("큐브의 전환 목록은 담은 순서이고 지금 줄을 표시한다", () => {
  expect(cubeList(good, cube(good, "B")).map((x) => [x.u.name, x.label, x.now])).toEqual([
    ["웹 앱 개발", "기획만", true],
    ["버그 고치기", "구현만", false],
  ]);
});

it("지워진 프리셋 줄을 빼도 지금 줄 표시는 원래 자리를 따른다", () => {
  const s = structuredClone(good);
  cube(s, "B").current = 1;
  s.usages = s.usages.filter((u) => u.id !== "u1");
  expect(cubeList(s, cube(s, "B")).map((x) => [x.u.name, x.now])).toEqual([["버그 고치기", true]]);
});
