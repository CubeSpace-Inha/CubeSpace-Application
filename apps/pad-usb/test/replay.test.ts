import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config";
import type { Out } from "../src/identity";
import { createRunner, runFrom } from "../src/runner";
import { DEFAULTS, sensorXy } from "../src/tracker";

async function* fixture() {
  for (const row of readFileSync(new URL("./fixtures/place-move-lift.txt", import.meta.url), "utf8").split("\n")) {
    if (!row) continue;
    const [ms, line] = row.split("\t");
    yield { ms: Number(ms), line: line! };
  }
}
const near = (a: [number, number] | null, b: [number, number]) =>
  a !== null && Math.hypot(a[0] - b[0], a[1] - b[1]) < 3;

describe("runFrom", () => {
  it("기록: 놓기 → 옮기기 → 빼기가 cube 메시지 열로 나온다", async () => {
    const outs: Out[] = [];
    await runFrom(fixture(), (o) => outs.push(o));
    const cubes = outs.flatMap((o) => (o.to === "core" && o.type === "cube" && !o.payload.lifted ? [o.payload] : []));
    expect(cubes.length).toBeGreaterThan(2);
    expect(cubes[0]!.id).toBe("E1:F1");
    expect(near(cubes[0]!.xy, sensorXy(2, 2))).toBe(true);
    expect(near(cubes.at(-2)!.xy, sensorXy(4, 8))).toBe(true);
    expect(cubes.at(-1)!.xy).toBeNull();
    expect(cubes.slice(1, -1).every((c) => c.xy !== null)).toBe(true);
    expect(outs.some((o) => o.to === "pad" && o.line === "ack,1\n")).toBe(true);
  });
});

describe("led·find·재연결", () => {
  const H = "H,1.0,AABBCCDDE1F1,0,0,0,0,0,0,0";
  const C = "C,1,up,AABBCCDDE1F1";
  const frame = (ms: number) => `F,${ms},${Array(77).fill(0).join(",")}`;
  const cmd = { cubeId: "E1:F1", glyph: "1", color: "#00FF00", blink: false };
  const padLines = (o: Out[]) => o.flatMap((x) => (x.to === "pad" ? [x.line] : []));

  it("led는 연결된 큐브에 줄로 가고, H 뒤에 마지막 led·padFrame을 다시 보낸다", () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    r.line(0, C);
    r.led(cmd);
    r.padFrame("a".repeat(384));
    expect(padLines(outs).filter((l) => l.startsWith("led,1,00FF00,0,"))).toHaveLength(1);
    outs.length = 0;
    r.line(10, H);
    expect(padLines(outs).some((l) => l.startsWith("led,1,00FF00,0,"))).toBe(true);
    expect(padLines(outs)).toContain(`W${"a".repeat(384)}\n`);
    expect(r.info()).toEqual({ padId: "AABBCCDDE1F1", fw: "1.0" });
  });

  it("find는 흰 깜빡임 2 s 뒤 마지막 led로 돌아간다", () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    r.line(0, C);
    r.line(0, frame(100));
    r.led(cmd);
    outs.length = 0;
    r.find("E1:F1");
    expect(padLines(outs)[0]).toMatch(/^led,1,FFFFFF,1,/);
    r.line(1000, frame(1100));
    expect(padLines(outs)).toHaveLength(1);
    r.line(2200, frame(2200));
    expect(padLines(outs)[1]).toMatch(/^led,1,00FF00,0,/);
  });
});

describe("parseConfig", () => {
  it("빈 설정은 기본값", () => {
    expect(parseConfig("{}")).toEqual({ vendorId: "303a", tracker: DEFAULTS });
  });
  it("준 값만 덮어쓰고 잘못된 값은 던진다", () => {
    const c = parseConfig('{"vendorId":"1234","tracker":{"onMv":150}}');
    expect(c.vendorId).toBe("1234");
    expect(c.tracker).toEqual({ ...DEFAULTS, onMv: 150 });
    expect(() => parseConfig('{"tracker":{"onMv":"x"}}')).toThrow();
  });
});
