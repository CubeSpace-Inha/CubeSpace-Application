import { expect, test } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";
import type { AppWindow, Snapshot } from "@cubespace/protocol";
import {
  cubeInfo,
  monitorName,
  sessionNote,
  sessionRows,
  sessionTabs,
  windowRows,
} from "../src/renderer/model/windows";

const cube = (n: string) => OK.cubes.find((c) => c.name === n)!;

test("큐브 칸 상태: 패드 위 묶임 · 패드 밖", () => {
  expect(cubeInfo(OK, cube("A")).state).toBe("bound");
  expect(cubeInfo(OK, cube("D")).state).toBe("out");
});

test("열린 창은 큐브에 묶인 창이 먼저, 사라진 창은 빠진다", () => {
  const rows = windowRows(OK);
  const firstFree = rows.findIndex((r) => !r.cube);
  expect(rows.slice(firstFree).every((r) => !r.cube)).toBe(true);
  expect(rows.some((r) => r.w.status === "relaunchable")).toBe(false);
});

const win = (status: AppWindow["status"], owner: string | null = null): AppWindow => ({
  id: `x${Math.random()}`,
  app: "메모장",
  title: "",
  owner,
  status,
});
const withWindows = (windows: AppWindow[]): Snapshot => ({ ...OK, windows });
const cubeA = cube("A");

test("탭 글자에 개수가 붙는다. 미배정에는 관리자 권한 · 응답 없음 창이 안 들어간다", () => {
  const s = withWindows([win("linked", "A"), win("linked"), win("minimized"), win("excluded"), win("noResponse")]);
  expect(sessionTabs(s)).toEqual([
    ["all", "전체 세션 · 5"],
    ["free", "미배정 · 2"],
  ]);
  expect(sessionRows(s, "free")).toHaveLength(2);
  expect(sessionRows(s, "all")).toHaveLength(5);
});

test("상태 글: 관리자 권한 · 응답 없음 · 큐브 · 쓰지 않는 창", () => {
  expect(sessionNote(win("excluded"), null).text).toBe("관리자 권한으로 실행된 창은 옮길 수 없어요");
  expect(sessionNote(win("noResponse"), cubeA).text).toBe("응답 없음");
  expect(sessionNote(win("linked"), cubeA)).toEqual({ text: "큐브 A", tone: "cube" });
  expect(sessionNote(win("minimized"), cubeA).text).toBe("큐브 A · 꺼짐");
  expect(sessionNote(win("minimized"), null)).toEqual({ text: "쓰지 않는 창 · 최소화됨", tone: "dim" });
  expect(sessionNote(win("linked"), null).text).toBe("쓰지 않는 창");
});

test("모니터 이름", () => {
  expect(monitorName(1)).toBe("주 모니터");
  expect(monitorName(2)).toBe("모니터 2");
});
