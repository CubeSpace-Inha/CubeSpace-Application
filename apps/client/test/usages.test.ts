import { expect, test } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";
import { cubeSettingText, usageRows } from "../src/renderer/model/usages";

const cube = (n: string) => OK.cubes.find((c) => c.name === n)!;

test("용도 줄: 틀 · 단계 칩 · 상태 글 · 담은 큐브", () => {
  const [a, b] = usageRows(OK).sort((x, y) => x.u.id.localeCompare(y.u.id));
  expect(a!.frame).toBe("개발");
  expect(a!.chips[0]).toBe("기획 · 읽기 · claude-code");
  expect(a!.chips[2]).toBe("구현 · 쓰기 · codex");
  expect(a!.holders.map((h) => `${h.cube.name}:${h.label}`)).toEqual(["B:사이클 전체", "C:기획"]);
  expect(b!.flags).toEqual(["미검증", "설치 필요"]);
});

test("담은 큐브의 now는 그 큐브의 지금 세팅만", () => {
  const rows = usageRows(OK);
  const u1 = rows.find((r) => r.u.id === "u1")!;
  const u2 = rows.find((r) => r.u.id === "u2")!;
  expect(u1.holders.map((h) => h.now)).toEqual([true, false]); // B는 하나뿐, C는 current 1이라 기획은 아님
  expect(u2.holders.map((h) => h.now)).toEqual([true]);
});

test("최근 저장한 용도가 먼저, 판과 시각이 meta에 든다", () => {
  const s = { ...OK, usages: OK.usages.map((u, i) => ({ ...u, savedAt: i, version: 2 })) };
  expect(usageRows(s).map((r) => r.u.id)).toEqual(["u2", "u1"]);
  expect(usageRows(s)[0]!.meta).toMatch(/^판 2 · \d+\/\d+ \d\d:\d\d$/);
});

test("큐브의 지금 세팅 글. 용도가 사라졌으면 null", () => {
  expect(cubeSettingText(OK, cube("C"))).toBe("강의 슬라이드 · 사이클 전체");
  expect(cubeSettingText({ ...OK, usages: [] }, cube("C"))).toBeNull();
  expect(cubeSettingText(OK, cube("A"))).toBeNull();
});
