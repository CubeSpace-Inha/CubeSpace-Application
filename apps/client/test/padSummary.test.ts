import { expect, it } from "vitest";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { padSummary } from "../src/renderer/model/padSummary";

it("연결된 큐브 수와 등록한 수, 센서, 밝기를 스냅샷에서 센다", () => {
  expect(padSummary(FIXTURES.good!)).toEqual({ linked: 6, total: 6, sensors: "모두 정상", brightness: 25 });
  expect(padSummary(FIXTURES.three!)).toMatchObject({ linked: 3, total: 3 });
});

it("끊긴 큐브는 연결 수에서 빠지고 고장 센서는 개수로 적는다", () => {
  expect(padSummary(FIXTURES.lost!)).toMatchObject({ linked: 5, total: 6 });
  const s = structuredClone(FIXTURES.good!);
  s.pad.badSensors = [3, 9];
  s.settings.prefs.padLed = 40;
  expect(padSummary(s)).toMatchObject({ sensors: "2개 고장", brightness: 40 });
});

it("패드가 PC와 끊기면 연결 0개와 알 수 없음이다", () => {
  expect(padSummary(FIXTURES.usb!)).toEqual({ linked: 0, total: 6, sensors: "알 수 없음", brightness: 25 });
});

it("잠든 큐브는 연결 수에서 뺀다", () => {
  const s = structuredClone(FIXTURES.good!);
  Object.assign(
    s.cubes.find((c) => c.name === "F")!,
    { link: "down", downReason: "sleep" },
  );
  expect(padSummary(s)).toMatchObject({ linked: 5, total: 6 });
});
