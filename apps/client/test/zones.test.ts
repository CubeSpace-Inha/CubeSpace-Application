import { expect, it } from "vitest";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { zoneColor, zones } from "../src/renderer/model/zones";

const s = FIXTURES.good!;
const cube = (n: string) => s.cubes.find((c) => c.name === n)!;

it("배치 사각형을 LED 칸으로 옮긴다", () => {
  expect(zones(s).map((z) => [z.cube.name, z.cells, z.color])).toEqual([
    ["A", [0, 11, 0, 15], "var(--z1)"],
    ["C", [12, 23, 8, 15], "var(--z2)"],
  ]);
});

it("살짝 뜬 큐브의 창 자리는 lifted다", () => {
  expect(zones(FIXTURES.lift!).map((z) => z.lifted)).toEqual([false, true]);
});

it("창 자리 색은 큐브에서 찾는다", () => {
  expect(zoneColor(s, cube("A"))).toBe("var(--z1)");
  expect(zoneColor(s, cube("C"))).toBe("var(--z2)");
});

it("AI 모드 큐브와 패드 밖 큐브는 창 자리 색이 없다", () => {
  expect(zoneColor(s, cube("B"))).toBeNull();
  expect(zoneColor(s, cube("D"))).toBeNull();
});

it("큐브가 없으면 창 자리도 없다", () => {
  expect(zones(FIXTURES.empty!)).toEqual([]);
});
