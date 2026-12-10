import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { A, B, rig } from "./rig";

// 패드 옆 버튼 더블클릭 = 게임 모드. 게임 중에는 큐브를 옮겨도 창 배치를 보내지 않는다

type R = Awaited<ReturnType<typeof rig>>;
let r: R;

beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
  await vi.advanceTimersByTimeAsync(0);
});
afterEach(() => vi.useRealTimers());

const frame = () => (r.pad.sent("padFrame").at(-1) as { cells: string }).cells;
const layouts = () => r.win.sent("applyLayout").length;
const doubleClick = async () => {
  r.pad.send("padButton", {});
  await vi.advanceTimersByTimeAsync(100);
  r.pad.send("padButton", {});
  await vi.advanceTimersByTimeAsync(0);
};

describe("패드 게임", () => {
  it("더블클릭으로 들어가면 패드에 벽돌깨기가 뜨고, 윗면에는 재생 표시가 뜬다", async () => {
    await doubleClick();
    expect(frame().slice(24, 48)).toBe("33".repeat(12));
    const led = r.pad.sent("led").at(-1) as { cubeId: string; glyph: string[] };
    expect(led.cubeId).toBe(A);
    expect(led.glyph).toHaveLength(8);
    expect(r.pad.sent("picClear").at(-1)).toEqual({ cubeId: A, scene: 255 });
  });

  it("버튼을 한 번만 누르면 게임이 시작되지 않는다", async () => {
    r.pad.send("padButton", {});
    await vi.advanceTimersByTimeAsync(1000);
    expect(frame()).not.toContain("33");
  });

  it("게임 중 큐브를 옮기면 패들만 따라오고 창 배치는 보내지 않는다", async () => {
    await doubleClick();
    const n = layouts();
    const before = frame();
    r.pad.send("cube", { id: A, xy: [150, 90] });
    await vi.advanceTimersByTimeAsync(300);
    expect(frame()).not.toBe(before);
    expect(layouts()).toBe(n);
  });

  it("한 번 두드리면 공이 나가고, 세 번 두드리면 처음부터 다시 시작한다", async () => {
    await doubleClick();
    const held = frame();
    r.pad.send("tap1", { id: A });
    await vi.advanceTimersByTimeAsync(600);
    expect(frame()).not.toBe(held);
    r.pad.send("tap3", { id: A });
    await vi.advanceTimersByTimeAsync(100);
    expect(frame().slice(24, 48)).toBe("33".repeat(12));
  });

  it("다시 더블클릭하면 나오고, 게임 중에 옮긴 큐브가 창 배치에 한 번 반영된다", async () => {
    await doubleClick();
    r.pad.send("cube", { id: A, xy: [150, 90] });
    await vi.advanceTimersByTimeAsync(100);
    const n = layouts();
    await doubleClick();
    expect(frame()).not.toContain("33");
    expect(r.cube(A).xy).toEqual([150, 90]);
    expect(layouts()).toBeGreaterThan(n);
  });

  it("패드 위 큐브를 모두 빼면 게임이 끝나고 창 화면으로 돌아간다", async () => {
    await doubleClick();
    r.pad.send("cube", { id: A, xy: null });
    r.pad.send("cube", { id: B, xy: null });
    await vi.advanceTimersByTimeAsync(100);
    expect(frame()).not.toContain("33");
  });

  it("패드가 끊기면 게임을 멈춘다", async () => {
    await doubleClick();
    r.pad.close();
    const n = r.pad.sent("padFrame").length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.pad.sent("padFrame")).toHaveLength(n);
  });
});
