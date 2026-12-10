import type { Cube, Snapshot } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { ICON_ROWS } from "../src/renderer/cube/led";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { blankPic, paint } from "../src/renderer/model/picEdit";
import { faceOf, heldPreset, heldWindow } from "../src/renderer/model/held";

const s = FIXTURES.good!;
const cube = (n: string, x: Snapshot = s): Cube => x.cubes.find((c) => c.name === n)!;

it("맡은 창은 제목과 앱 이름이고, 제목이 없거나 앱 이름과 같으면 이름 하나만이다", () => {
  expect(heldWindow(s, cube("A"))).toMatchObject({ title: "cube-space", sub: "VS Code", icon: "VS Code" });
  const t = structuredClone(s);
  t.windows.find((w) => w.id === "w1")!.title = "";
  expect(heldWindow(t, cube("A", t))).toMatchObject({ title: "VS Code", sub: "" });
  // 제목과 앱 이름이 같으면(대소문자 · 공백 무시) 앱 이름 줄은 빈다
  t.windows.find((w) => w.id === "w1")!.title = " vs code ";
  expect(heldWindow(t, cube("A", t))).toMatchObject({ title: "vs code", sub: "" });
  expect(heldWindow(s, cube("B"))).toBeNull();
});

it("창 모드는 앱 아이콘, AI 모드는 틀 아이콘이다", () => {
  expect(faceOf(s, cube("A"))).toMatchObject({ icon: "VS Code", dim: false, brightness: 0.94 });
  expect(faceOf(s, cube("B"))).toEqual({ icon: "code", dim: false, brightness: 0.94 });
  const t = structuredClone(s);
  cube("B", t).current = 0;
  cube("B", t).settings = [{ usage: "u2", stage: "all" }];
  expect(faceOf(t, cube("B", t)).icon).toBe("doc");
});

it("맡은 것이 없으면 패드 위는 물음표, 밖은 점이다", () => {
  const t = structuredClone(s);
  cube("C", t).window = null;
  expect(faceOf(t, cube("C", t))).toEqual({ icon: "q", dim: false, brightness: 0.94 });
  expect(faceOf(s, cube("E"))).toMatchObject({ icon: "full" });
  const u = structuredClone(s);
  Object.assign(cube("F", u), { settings: [] });
  expect(faceOf(u, cube("F", u))).toEqual({ icon: "dot", dim: false, brightness: 0.55 });
});

it("도크에서 맡은 것이 없으면 충전 그림이고 100%면 가득 찬 그림이다", () => {
  const t = structuredClone(s);
  const d = cube("D", t);
  d.window = null;
  expect(faceOf(t, d)).toEqual({ icon: "chg", dim: false, brightness: 0.73 });
  expect(faceOf(t, cube("E", t))).toEqual({ icon: "full", dim: false, brightness: 0.73 });
});

it("도크에서도 연결된 큐브의 앱 아이콘은 밝게 보인다", () => {
  expect(faceOf(s, cube("D"))).toMatchObject({ icon: "Chrome", dim: false, brightness: 0.73 });
});

it("패드 연결이나 무선이 끊기면 어둡게 한다", () => {
  const t = structuredClone(s);
  Object.assign(cube("D", t), { link: "down", downReason: "dock" });
  expect(faceOf(t, cube("D", t))).toMatchObject({ dim: true, brightness: 0.4 });
  expect(faceOf(FIXTURES.usb!, cube("A", FIXTURES.usb!)).dim).toBe(true);
  expect(faceOf(FIXTURES.lost!, cube("F", FIXTURES.lost!)).dim).toBe(true);
});

it("지금 프리셋은 current가 가리키는 줄이다", () => {
  expect(heldPreset(s, cube("B"))).toMatchObject({ title: "웹 앱 개발", sub: "기획만", icon: "code" });
  const t = structuredClone(s);
  cube("B", t).settings = [{ usage: "u3", stage: "implement" }];
  expect(heldPreset(t, cube("B", t))).toMatchObject({ title: "버그 고치기", sub: "구현만" });
  expect(heldPreset(s, cube("C"))).toBeNull();
});

it("새로 더한 도안 키가 있다", () => {
  for (const k of ["code", "doc", "q", "dot", "chg", "full"]) expect(ICON_ROWS).toHaveProperty(k);
});

it("창 모드 큐브는 OS가 읽은 그림을 표시하고 앱에 저장한 그림이 있으면 우선한다", () => {
  const t = structuredClone(s);
  const c = cube("A", t);
  const w = t.windows.find((x) => x.id === c.window)!;
  w.app = "새 프로그램";
  w.icon = paint(blankPic(), 0, 15, 1);
  expect(faceOf(t, c)).toMatchObject({ pic: w.icon });
  t.led.apps[w.app] = paint(blankPic(), 0, 23, 1);
  expect(faceOf(t, c)).toMatchObject({ pic: t.led.apps[w.app] });
});
