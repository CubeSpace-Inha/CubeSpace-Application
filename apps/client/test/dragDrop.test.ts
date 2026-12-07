import { expect, it } from "vitest";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { addedText, dropCalls, removedText } from "../src/renderer/model/dragDrop";

const good = FIXTURES.good!;
const usage = (id: string) => good.usages.find((u) => u.id === id)!;

it("쓰지 않는 프리셋을 큐브 B에 놓으면 전체 과정으로 담는다", () => {
  expect(dropCalls(good, "u4", { cube: 1 })).toEqual({ add: [1, { usage: "u4", stage: "all" }], remove: [] });
});

it("A · C 같은 큐브에 담긴 프리셋을 쓰지 않는 쪽에 놓으면 담긴 큐브 전부에서 뺀다", () => {
  const s = structuredClone(good);
  s.cubes[0]!.settings = [{ usage: "u4", stage: "all" }];
  s.cubes[2]!.settings = [{ usage: "u4", stage: "all" }];
  expect(dropCalls(s, "u4", "unused")).toEqual({ remove: [0, 2] });
});

it("이미 그 큐브에 전체 과정으로 있는 것을 놓으면 둘 다 빈다", () => {
  expect(dropCalls(good, "u2", { cube: 3 })).toEqual({ remove: [] });
});

it("그 큐브에 일부 과정만 있으면 전체 과정으로 담는다", () => {
  expect(dropCalls(good, "u3", { cube: 0 }).add).toEqual([0, { usage: "u3", stage: "all" }]);
});

it("쓰지 않는 프리셋을 쓰지 않는 쪽에 놓으면 뺄 것이 없다", () => {
  expect(dropCalls(good, "u4", "unused")).toEqual({ remove: [] });
});

it("알림 글은 프리셋 화면의 글과 같다", () => {
  expect(addedText(FIXTURES.good!.frames, "B", usage("u1"))).toBe(
    "큐브 B에 ‘웹 앱 개발’ 프리셋을 담았어요. 범위는 전체 과정",
  );
  expect(removedText(["A", "C"], usage("u1"))).toBe(
    "큐브 A, C에서 ‘웹 앱 개발’ 프리셋을 뺐어요. 이제 쓰지 않는 프리셋이에요",
  );
});

it("지금 화면 CSS: 1180 아래는 바를 오른쪽에 두고 폭만 256으로 줄이며, 860 아래에서만 한 열로 내려간다", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync("src/renderer/screens/NowScreen.css", "utf8"); // 시험은 apps/client에서 돈다
  const block = (w: number) => {
    const at = css.indexOf(`@container app (max-width: ${w}px) {`);
    expect(at).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf("\n}\n", at));
  };
  expect(block(1180)).toContain("grid-template-columns: minmax(0, 1fr) 256px");
  expect(block(1180)).not.toContain("border-top");
  expect(block(860)).toContain("grid-template-columns: minmax(0, 1fr);");
  expect(block(860)).toContain("border-top: 1px solid var(--line)");
});
