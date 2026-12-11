import { expect, it } from "vitest";
import type { Out } from "../src/identity";
import { createRunner } from "../src/runner";

const H = "H,1.0,AABBCCDDE1F1,0,0,0,0,0,0,0";
// 첫 칸만 v, 나머지는 0인 한 프레임
const frame = (ms: number, v: number) => `F,${ms},${[v, ...Array<number>(76).fill(0)].join(",")}`;
const sent = (o: Out[]) => o.flatMap((x) => (x.to === "core" && x.type === "sensors" ? [x.payload] : []));

it("센서 테스트 중에는 50 ms 프레임마다 값과 켠 뒤 칸마다의 최댓값을 보낸다", () => {
  const outs: Out[] = [];
  const r = createRunner((o) => outs.push(o));
  r.line(0, H);
  r.line(0, frame(0, 999)); // 켜기 전 값은 최댓값에 넣지 않는다
  r.sensors(true);
  r.line(0, frame(50, 300));
  r.line(0, frame(100, 900)); // 같은 시각에 받아도 빠뜨리지 않는다
  r.line(0, frame(150, 100));
  expect(sent(outs).map((p) => [p.mv[0], p.peak[0]])).toEqual([
    [300, 300],
    [900, 900],
    [100, 900],
  ]);
  r.sensors(false);
  r.line(0, frame(200, 50));
  expect(sent(outs)).toHaveLength(3);
  r.sensors(true); // 다시 켜면 새로 모은다
  r.line(0, frame(250, 40));
  expect(sent(outs).at(-1)!.peak[0]).toBe(40);
});
