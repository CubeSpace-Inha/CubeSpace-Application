// @vitest-environment node
import { expect, it } from "vitest";
import type { Cube } from "@cubespace/protocol";
import { deviceStatus, trayStatus } from "../src/main/deviceStatus";
import { OK } from "../src/renderer/dev/fixtures";

const cube = (changes: Partial<Cube>): Cube => ({ ...OK.cubes[0]!, ...changes });

it("연결된 패드와 각 큐브의 배터리를 표시하고 연결된 큐브 수를 요약한다", () => {
  const status = deviceStatus({ ...OK, cubes: [cube({ name: "A", battPct: 78 }), cube({ name: "B", battPct: 0 })] });
  expect(trayStatus(status)).toEqual(["패드 연결 · 큐브 2/2대 연결", "A 78%", "B 0%"]);
});

it("무선 끊김은 마지막 값, 처음부터 모르는 배터리는 미확인, 충전 중은 상태와 함께 적는다", () => {
  const status = deviceStatus({
    ...OK,
    cubes: [
      cube({ name: "A", link: "down", downReason: "link", battPct: 12 }),
      cube({ name: "B", battPct: null }),
      cube({ name: "C", xy: null, docked: true, charging: true, battPct: 60 }),
    ],
  });
  expect(trayStatus(status)).toEqual([
    "패드 연결 · 큐브 2/3대 연결",
    "A 연결 끊김 · 마지막 12%",
    "B 잔량 미확인",
    "C 충전 중 60%",
  ]);
});

it("패드·서비스가 끊기면 이전 큐브 값을 현재 값으로 보이지 않는다", () => {
  expect(trayStatus(deviceStatus({ ...OK, pad: { ...OK.pad, session: "lost" } }))).toEqual(["패드 연결 끊김"]);
  expect(trayStatus(deviceStatus(null))).toEqual(["서비스 연결 끊김"]);
  expect(trayStatus(deviceStatus({ ...OK, cubes: [] }))).toEqual(["패드 연결", "등록된 큐브 없음"]);
});
