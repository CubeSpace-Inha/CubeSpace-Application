import type { Snapshot } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { windowRows } from "../src/renderer/model/windowRows";

const s = FIXTURES.good!;
const clone = (fn: (x: Snapshot) => void) => {
  const x = structuredClone(s);
  fn(x);
  return x;
};

it("지금 맡은 창, 기억 중인 창, 쓰지 않는 창 순서다", () => {
  expect(windowRows(s).map((r) => r.state)).toEqual(["now", "now", "memory", "free", "free", "free", "free", "locked"]);
  expect(windowRows(s).map((r) => r.w.id)).toEqual(["w1", "w3", "w2", "w4", "w5", "w6", "w7", "w8"]);
  expect(windowRows(s)[0]!.owner?.name).toBe("A");
});

it("도크의 큐브가 맡은 창과 AI 모드 큐브가 기억하는 창은 기억 중이다", () => {
  const x = clone((t) => {
    t.cubes.find((c) => c.name === "B")!.window = "w4";
    t.windows.find((w) => w.id === "w4")!.owner = "B";
  });
  const st = Object.fromEntries(windowRows(x).map((r) => [r.w.id, r.state]));
  expect(st).toMatchObject({ w2: "memory", w4: "memory" });
});

it("관리자 권한 창은 옮길 수 없는 창이다", () => {
  expect(windowRows(s).find((r) => r.w.id === "w8")).toMatchObject({ state: "locked", owner: null });
});

it("다시 열 수 있는 창과 사라진 창은 뺀다", () => {
  const x = clone((t) => {
    t.windows.find((w) => w.id === "w4")!.status = "relaunchable";
    t.windows.find((w) => w.id === "w5")!.status = "gone";
  });
  expect(windowRows(x).map((r) => r.w.id)).toEqual(["w1", "w3", "w2", "w6", "w7", "w8"]);
});

it("등록한 큐브가 없으면 모두 쓰지 않는 창이다", () => {
  expect(windowRows(FIXTURES.empty!).map((r) => r.state)).toEqual([
    "free",
    "free",
    "free",
    "free",
    "free",
    "free",
    "free",
    "locked",
  ]);
});

it("큐브 셋만 등록하면 D가 맡던 창은 쓰지 않는 창이다", () => {
  expect(windowRows(FIXTURES.three!).find((r) => r.w.id === "w2")!.state).toBe("free");
});
