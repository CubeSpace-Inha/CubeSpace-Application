import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDiag } from "../src/diag";
import { testCells } from "../src/padLink";
import { A, rig } from "./rig";

describe("createDiag", () => {
  it("최근 값의 마지막 · 평균 · 최대를 낸다", () => {
    const d = createDiag();
    expect(d.get().stats.usb).toBeNull();
    for (const v of [10, 20, 30]) d.add("usb", v);
    expect(d.get().stats.usb).toEqual({ last: 30, avg: 20, max: 30, n: 3 });
  });

  it("30개만 쥐고, 음수 · 숫자 아님은 버린다", () => {
    const d = createDiag();
    for (let i = 0; i < 40; i++) d.add("layout", i);
    d.add("layout", -1);
    d.add("layout", NaN);
    expect(d.get().stats.layout).toMatchObject({ n: 30, last: 39, max: 39 });
  });

  it("큐브 자리 알림 뒤 2초 안에 나간 배치만 반응 시간으로 잰다", () => {
    let t = 0;
    const d = createDiag(() => t);
    d.moved();
    t = 4;
    d.layoutSent();
    d.layoutSent(); // 알림 없이 나간 배치는 세지 않는다
    expect(d.get().stats.react).toMatchObject({ last: 4, n: 1 });
    d.moved();
    t = 3000;
    d.layoutSent();
    expect(d.get().stats.react).toMatchObject({ n: 1 });
  });

  it("clear는 그 값만 지우고, usb를 지우면 센서 값도 버린다", () => {
    const d = createDiag();
    d.add("usb", 5);
    d.add("winPipe", 1);
    d.setSensors([1, 2], [3, 4]);
    d.clear(["usb"]);
    expect(d.get()).toMatchObject({ stats: { usb: null, winPipe: { n: 1 } }, sensors: null, sensorPeak: null });
  });
});

describe("testCells", () => {
  it("모드마다 24 × 16칸 그림", () => {
    expect(testCells("off", 0)).toBeNull();
    expect(testCells("cubes", 0)).toBeNull();
    expect(testCells("white", 0)).toBe("w".repeat(384));
    expect(testCells("cycle", 0)).toBe("1".repeat(384));
    expect(testCells("cycle", 7500)).toBe("2".repeat(384)); // 7초 → 여덟째 색 = 2
    expect(testCells("colors", 0)!.slice(0, 24)).toBe("111122223333444455556666");
  });
});

describe("패드 링크 테스트 모드", () => {
  let r: Awaited<ReturnType<typeof rig>>;
  const diag = createDiag();
  beforeEach(async () => {
    vi.useFakeTimers();
    r = await rig({}, { diag });
  });
  afterEach(() => vi.useRealTimers());

  it("LED 테스트는 패드 그림을 바꾸고, 끄면 원래 그림으로 돌아온다", () => {
    const before = r.pad.sent("padFrame").at(-1);
    r.link.setTest({ led: "white", sensors: false });
    expect(r.pad.sent("padFrame").at(-1)).toEqual({ cells: "w".repeat(384) });
    r.link.setTest({ led: "off", sensors: false });
    expect(r.pad.sent("padFrame").at(-1)).toEqual(before);
  });

  it("색 순환은 1초마다 다시 그린다", () => {
    vi.setSystemTime(0);
    r.link.setTest({ led: "cycle", sensors: false });
    vi.advanceTimersByTime(1000);
    expect(r.pad.sent("padFrame").at(-1)).toEqual({ cells: "2".repeat(384) });
    r.link.setTest({ led: "off", sensors: false });
  });

  it("큐브 윗면 테스트는 큐브마다 8 × 8칸을 모두 흰색으로 켠다", () => {
    r.link.setTest({ led: "cubes", sensors: false });
    expect(r.pad.sent("led").at(-1)).toMatchObject({
      glyph: Array(8).fill("########"),
      color: "#FFFFFF",
      blink: false,
    });
    r.link.setTest({ led: "off", sensors: false });
    expect(
      r.pad
        .sent("led")
        .filter((l) => (l as { cubeId: string }).cubeId === A)
        .at(-1),
    ).not.toMatchObject({ glyph: Array(8).fill("########") });
  });

  it("센서 테스트를 켜면 패드에 알리고, 받은 값과 최댓값을 진단에 둔다. 끄면 버린다", () => {
    r.link.setTest({ led: "off", sensors: true });
    expect(r.pad.sent("sensors").at(-1)).toEqual({ on: true });
    r.pad.send("sensors", { mv: [7, 8, 9], peak: [70, 8, 90] });
    expect(diag.get()).toMatchObject({ sensors: [7, 8, 9], sensorPeak: [70, 8, 90] });
    r.link.setTest({ led: "off", sensors: false });
    expect(r.pad.sent("sensors").at(-1)).toEqual({ on: false });
    expect(diag.get()).toMatchObject({ sensors: null, sensorPeak: null });
  });

  it("USB 왕복과 큐브 이동 → 배치 반응을 잰다", async () => {
    r.pad.send("stats", { usbRttMs: 12.5 });
    expect(diag.get().stats.usb?.last).toBe(12.5);
    const n = r.win.sent("applyLayout").length;
    r.pad.send("cube", { id: A, xy: null }); // 빼면 남은 창을 다시 나눈다
    await vi.advanceTimersByTimeAsync(10);
    expect(r.win.sent("applyLayout").length).toBeGreaterThan(n);
    expect(diag.get().stats.react?.n).toBeGreaterThan(0);
    expect(diag.get().stats.layout?.n).toBeGreaterThan(0);
  });
});
