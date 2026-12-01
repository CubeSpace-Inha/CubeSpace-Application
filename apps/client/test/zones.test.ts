import { expect, it } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { zoneColor, zones } from "../src/renderer/model/zones";

const s = FIXTURES.good!;
const cube = (n: string) => s.cubes.find((c) => c.name === n)!;

it("배치 사각형을 LED 칸으로 옮긴다. AI 칸(ai:<mac4>)은 그 AI 모드 큐브의 칸이고 색은 배치 차례를 따른다", () => {
  expect(zones(s).map((z) => [z.cube.name, z.cells, z.color])).toEqual([
    ["A", [0, 11, 0, 15], "var(--z1)"],
    ["B", [12, 23, 0, 7], "var(--z2)"],
    ["C", [12, 23, 8, 15], "var(--z3)"],
  ]);
});

it("살짝 뜬 큐브의 창 자리는 lifted다", () => {
  expect(zones(FIXTURES.lift!).map((z) => z.lifted)).toEqual([false, false, true]);
});

it("창 자리 색은 큐브에서 찾는다", () => {
  expect(zoneColor(s, cube("A"))).toBe("var(--z1)");
  expect(zoneColor(s, cube("B"))).toBe("var(--z2)");
  expect(zoneColor(s, cube("C"))).toBe("var(--z3)");
});

it("패드 밖 큐브는 창 자리 색이 없다", () => {
  expect(zoneColor(s, cube("D"))).toBeNull();
  expect(zoneColor(s, cube("F"))).toBeNull();
});

it("큐브가 없으면 창 자리도 없다", () => {
  expect(zones(FIXTURES.empty!)).toEqual([]);
});

it("가짜 API의 모드 바꾸기는 칸을 지키는 큐브의 열쇠만 바꾸고, 맡은 창이 없는 큐브가 창 모드로 오면 칸을 내놓는다", async () => {
  const { api } = createFakeApi(s);
  const now = () => api.getSnapshot();
  await api.setMode(0, "ai");
  expect((await now()).layout.map((p) => p.window)).toEqual(["ai:3F:A1", "ai:7C:22", "w3"]);
  expect(zones(await now()).map((z) => [z.cube.name, z.cells])).toEqual(zones(s).map((z) => [z.cube.name, z.cells]));
  await api.setMode(0, "window");
  expect((await now()).layout).toEqual(s.layout);
  await api.setMode(1, "window"); // B는 맡은 창이 없다
  expect((await now()).layout.map((p) => p.window)).toEqual(["w1", "w3"]);
});
