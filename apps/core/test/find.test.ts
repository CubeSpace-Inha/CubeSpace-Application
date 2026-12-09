import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LETTER_ROWS } from "@cubespace/protocol";
import { A, B, rig } from "./rig";

describe("깜빡이기", () => {
  let r: Awaited<ReturnType<typeof rig>>;
  beforeEach(async () => {
    vi.useFakeTimers();
    r = await rig();
  });
  afterEach(() => vi.useRealTimers());

  it("등록된 큐브는 윗면에 자기 이름 글자를 띄운다", async () => {
    await r.api.findDevice(A);
    await r.api.findDevice(B);
    expect(r.pad.sent("find")).toEqual([
      { cubeId: A, glyph: LETTER_ROWS.A },
      { cubeId: B, glyph: LETTER_ROWS.B },
    ]);
  });

  it("A ~ F 글자는 8 × 8 도안이고 서로 다르다", () => {
    const all = Object.values(LETTER_ROWS);
    expect(Object.keys(LETTER_ROWS)).toEqual(["A", "B", "C", "D", "E", "F"]);
    for (const g of all) expect(g.map((l) => l.length)).toEqual(Array(8).fill(8));
    expect(new Set(all.map((g) => g.join())).size).toBe(6);
  });
});
