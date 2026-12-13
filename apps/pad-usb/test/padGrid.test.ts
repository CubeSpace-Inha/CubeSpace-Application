import { describe, expect, it } from "vitest";
import type { Out } from "../src/identity";
import { out } from "../src/lines";
import { createRunner } from "../src/runner";

const H = "H,1.0,AABBCCDDE1F1,0,0,0,0,0,0,0";
const lines = (o: Out[]) => o.flatMap((x) => (x.to === "pad" ? [x.line] : []));

describe("bloom · grid 줄 모양", () => {
  it("펌웨어가 읽는 모양으로 만든다", () => {
    expect(out.bloom(2, [3, 4, 9, 12])).toBe("bloom,2,3,4,9,12\n");
    expect(out.grid(3, 4, false)).toBe("grid,3,4,move\n");
    expect(out.grid(3, 8, true)).toBe("grid,3,8,rest\n");
    expect(out.grid(3, null)).toBe("grid,3,off\n");
  });
});

describe("runner 보내기", () => {
  const make = () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    outs.length = 0;
    return { r, outs };
  };

  it("padBloom은 바로 보내고 H 뒤 다시 보내지 않는다", () => {
    const { r, outs } = make();
    r.bloom(2, [3, 4, 9, 12]);
    expect(lines(outs)).toEqual(["bloom,2,3,4,9,12\n"]);
    outs.length = 0;
    r.line(1, H);
    expect(lines(outs).filter((l) => l.startsWith("bloom"))).toEqual([]);
  });

  it("padGrid는 바로 보내고 H 뒤 다시 보낸다", () => {
    const { r, outs } = make();
    r.grid(3, 4, false);
    expect(lines(outs)).toEqual(["grid,3,4,move\n"]);
    outs.length = 0;
    r.line(1, H);
    expect(lines(outs)).toContain("grid,3,4,move\n");
  });

  it("zone null 뒤 H에는 보내지 않는다", () => {
    const { r, outs } = make();
    r.grid(3, 4, false);
    r.grid(3, null);
    outs.length = 0;
    r.line(1, H);
    expect(lines(outs).filter((l) => l.startsWith("grid"))).toEqual([]);
  });

  it("coreLost는 기억한 grid를 끄고 잊는다", () => {
    const { r, outs } = make();
    r.grid(3, 4, true);
    outs.length = 0;
    r.coreLost();
    expect(lines(outs)).toContain("grid,3,off\n");
    outs.length = 0;
    r.line(1, H);
    expect(lines(outs).filter((l) => l.startsWith("grid"))).toEqual([]);
    r.coreLost();
    expect(lines(outs).filter((l) => l.startsWith("grid"))).toEqual([]);
  });
});
