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
  const C = "C,1,up,aa:bb:cc:dd:e1:f1"; // 펌웨어는 소문자 콜론 꼴로 보낸다
  const frame = (ms: number) => `F,${ms},${Array(77).fill(0).join(",")}`;
  const cmd = { cubeId: "E1:F1", glyph: "1", color: "#00FF00", blink: false };
  const padLines = (o: Out[]) => o.flatMap((x) => (x.to === "pad" ? [x.line] : []));

  it("전체 다시 찾기는 연결된 큐브를 보존하고 검색을 패드로 보낸다", () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    r.line(0, frame(100));
    r.line(0, C);
    const before = r.cubes();
    outs.length = 0;
    r.rescan();
    expect(padLines(outs)).toEqual(["scan\n"]);
    expect(r.cubes()).toEqual(before);
    r.line(100, "C,2,up,aa:bb:cc:dd:e1:f2");
    expect(r.cubes().map((c) => c.id)).toEqual(["E1:F1", "E1:F2"]);
  });

  it("led는 연결된 큐브에 줄로 가고, H 뒤에 마지막 led·padFrame을 다시 보낸다", () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    r.line(0, frame(100));
    r.line(0, C);
    r.led(cmd);
    r.padFrame("a".repeat(384));
    expect(padLines(outs).filter((l) => l.startsWith("led,1,00FF00,0,"))).toHaveLength(1);
    outs.length = 0;
    r.line(10, H);
    r.line(10, frame(5));
    r.line(10, C); // 재시작한 패드의 슬롯은 C가 다시 알린다
    expect(padLines(outs).some((l) => l.startsWith("led,1,00FF00,0,"))).toBe(true);
    expect(padLines(outs)).toContain(`W${"a".repeat(384)}\n`);
    expect(r.info()).toEqual({ padId: "AABBCCDDE1F1", fw: "1.0" });
  });

  it("패드 목록으로 놓친 연결과 끊김만 복구하고 같은 슬롯은 그대로 둔다", () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    r.line(0, frame(100));
    r.line(0, C);
    r.line(0, "C,2,up,aa:bb:cc:dd:e1:f2");
    outs.length = 0;
    r.line(1, "L,aabbccdde1f1,-,aabbccdde1f3");
    expect(r.cubes().map(({ id, link }) => [id, link])).toEqual([
      ["E1:F1", "up"],
      ["E1:F2", "down"],
      ["E1:F3", "up"],
    ]);
    expect(padLines(outs).every((line) => !line.startsWith("error,1,"))).toBe(true);
    expect(outs.filter((o) => o.to === "core" && o.type === "sync")).toHaveLength(1);
    const before = r.cubes();
    outs.length = 0;
    r.line(2, "L,aabbccdde1f1,-,aabbccdde1f3");
    r.line(3, "L,aabbccdde1f1,BAD");
    expect(r.cubes()).toEqual(before);
    expect(padLines(outs)).toEqual([]);
  });

  it("깜빡이던 미등록 큐브가 끊겼다가 돌아오면 기본 얼굴을 돌려준다", () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    r.line(0, C);
    r.line(0, frame(100));
    r.find("E1:F1");
    r.line(100, "C,1,down");
    r.line(2000, frame(2100));
    outs.length = 0;
    r.line(3000, C);
    expect(padLines(outs)).toContain("led,1,FFFFFF,0,0000000000000000\n");
  });

  it("표시를 배정받은 적 없는 큐브도 신호 뒤 기본 얼굴로 돌아간다", () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    r.line(0, C);
    r.line(0, frame(100));
    outs.length = 0;
    r.find("E1:F1");
    r.line(2000, frame(2100));
    expect(padLines(outs)).toEqual(["led,1,FFFFFF,1,3C4299A5A599423C\n", "led,1,FFFFFF,0,0000000000000000\n"]);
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
    // 찾기는 맡은 도안과 상관없이 켬 도안(동그라미)을 흰색으로 깜빡인다
    expect(padLines(outs)[0]).toBe("led,1,FFFFFF,1,3C4299A5A599423C\n");
    r.line(1000, frame(1100));
    expect(padLines(outs)).toHaveLength(1);
    r.line(2200, frame(2200));
    expect(padLines(outs)[1]).toMatch(/^led,1,00FF00,0,/);
  });
});

it("안 묶인 큐브(빈 도안)를 찾아도 깜빡임이 보인다", () => {
  const outs: Out[] = [];
  const r = createRunner((o) => outs.push(o));
  r.line(0, "H,1.0,aa:bb:cc:dd:e1:f1,0,0,0,0,0,0,0");
  r.line(0, "C,1,up,aa:bb:cc:dd:e1:f1");
  r.line(0, `F,100,${Array(77).fill(0).join(",")}`);
  r.led({ cubeId: "E1:F1", glyph: "none", color: "#FFFFFF", blink: false });
  outs.length = 0;
  r.find("E1:F1");
  expect(outs).toEqual([{ to: "pad", line: "led,1,FFFFFF,1,3C4299A5A599423C\n" }]);
});

describe("방향·재시작", () => {
  const H = "H,1.0,AABBCCDDE1F1,0,0,0,0,0,0,0";
  const C = "C,1,up,aa:bb:cc:dd:e1:f1"; // 펌웨어는 소문자 콜론 꼴로 보낸다
  const frame = (ms: number) => `F,${ms},${Array(77).fill(0).join(",")}`;
  const cmd = { cubeId: "E1:F1", glyph: ["#", "", "", "", "", "", "", ""], color: "#00FF00", blink: false };
  const leds = (o: Out[]) => o.flatMap((x) => (x.to === "pad" && x.line.startsWith("led,") ? [x.line] : []));
  // 기록의 놓기·옮기기 구간까지 먹여 큐브가 자리를 잡은 상태로 만든다
  const setup = () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    const rows = readFileSync(new URL("./fixtures/place-move-lift.txt", import.meta.url), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((x) => x.split("\t") as [string, string]);
    const end = rows.findIndex((x) => x[1].startsWith("E,1,2,removed"));
    for (const [ms, line] of rows.slice(0, end)) r.line(Number(ms), line);
    r.led(cmd);
    return { outs, r };
  };

  it("D 줄은 core에 dial로 가고 그림을 다시 보내지 않는다. dock이면 0도 그림을 다시 보낸다", () => {
    const { outs, r } = setup();
    const first = leds(outs)[0]!;
    outs.length = 0;
    r.line(10, "D,1,2,2");
    expect(outs).toContainEqual({ to: "core", type: "dial", payload: { id: "E1:F1", level: 2 } });
    expect(leds(outs)).toHaveLength(0);
    outs.length = 0;
    r.line(20, "E,1,3,dock");
    expect(leds(outs)).toEqual([first]);
  });

  it("B 줄 상태 1이면 dock처럼 0도 그림을 다시 보낸다", () => {
    const { outs, r } = setup();
    const first = leds(outs)[0]!;
    outs.length = 0;
    r.line(10, "B,1,5,4100,88,1");
    expect(leds(outs)).toEqual([first]);
  });

  it("core의 error는 그 큐브 슬롯의 error 줄로 간다. 모르는 큐브는 버린다", () => {
    const { outs, r } = setup();
    outs.length = 0;
    r.error("E1:F1", true);
    r.error("ZZ:99", true);
    r.error("E1:F1", false);
    expect(outs.flatMap((x) => (x.to === "pad" ? [x.line] : []))).toEqual(["error,1,1\n", "error,1,0\n"]);
  });

  it("큐브는 오류 표시를 쥐고 있으므로 다시 붙을 때(C,up)와 H 뒤에 그 큐브의 오류 상태를 다시 보낸다", () => {
    const { outs, r } = setup();
    const errs = () => outs.flatMap((x) => (x.to === "pad" && x.line.startsWith("error,") ? [x.line] : []));
    r.error("E1:F1", true);
    outs.length = 0;
    r.line(4100, "C,1,down");
    r.line(4100, C);
    expect(errs()).toEqual(["error,1,1\n"]);
    expect(leds(outs)).toHaveLength(1);
    outs.length = 0;
    r.line(4100, "C,2,up,aa:bb:cc:dd:e2:f2"); // core가 오류를 말한 적 없는 큐브는 끔으로 맞춘다
    expect(errs()).toEqual(["error,2,0\n"]);
    outs.length = 0;
    r.line(4100, H);
    expect(errs()).toEqual(["error,1,1\n", "error,2,0\n"]);
  });

  it("둘째 H는 시계 상태를 새로 만들고 onRestart를 부른다", () => {
    const outs: Out[] = [];
    let restarts = 0;
    const r = createRunner(
      (o) => outs.push(o),
      {},
      () => restarts++,
    );
    r.line(0, H);
    expect(restarts).toBe(0);
    r.line(0, C);
    r.line(0, frame(90000));
    r.line(5, H);
    r.line(5, C);
    r.line(5, "E,1,1,placed");
    expect(restarts).toBe(0); // 다음 F를 봐야 안다
    r.line(10, frame(50)); // millis()가 뒤로 감 = 재시작
    expect(restarts).toBe(1);
    r.line(60, frame(100));
    expect(r.cubes().map((c) => c.xy)).toEqual([null]);
  });

  it("부팅 H 뒤 hello 답 H가 또 와도 ms가 늘어나면 재시작이 아니고 슬롯을 지킨다", () => {
    const outs: Out[] = [];
    let restarts = 0;
    const r = createRunner(
      (o) => outs.push(o),
      {},
      () => restarts++,
    );
    r.line(0, H);
    r.line(0, frame(100));
    r.line(0, C);
    r.led(cmd);
    r.line(10, frame(150));
    outs.length = 0;
    r.line(20, H);
    r.line(30, frame(200));
    expect(restarts).toBe(0);
    expect(leds(outs)).toHaveLength(1); // H 뒤 마지막 led 다시 보냄: 슬롯이 남아 있다
  });

  it("첫 F 전의 C·E는 쌓았다가 첫 F 뒤 패드 시계로 순서대로 처리한다", () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(500, H);
    r.line(500, C);
    r.line(500, "E,1,1,placed");
    expect(r.cubes()).toEqual([]);
    r.line(600, frame(7000));
    expect(r.cubes().map((c) => c.id)).toEqual(["E1:F1"]);
  });
});

it("K 줄(옆 버튼 짧게)은 누를 때마다 core에 padButton", () => {
  const outs: Out[] = [];
  const r = createRunner((o) => outs.push(o));
  r.line(0, "H,1.0,aa:bb:cc:dd:e1:f1,0,0,0,0,0,0,0");
  r.line(0, `F,100,${Array(77).fill(0).join(",")}`);
  r.line(10, "K,1");
  r.line(20, "K,2");
  expect(outs.filter((o) => o.to === "core")).toEqual([
    { to: "core", type: "padButton", payload: {} },
    { to: "core", type: "padButton", payload: {} },
  ]);
});

describe("패드 시계(millis) 넘어감", () => {
  const C = "C,1,up,aa:bb:cc:dd:e1:f1";
  const id = "E1:F1";
  // 빛 하나가 P에 켜진 F 줄
  const P = sensorXy(2, 2);
  const lit = (ms: number) => {
    const mv: number[] = [];
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 11; c++) {
        const [x, y] = sensorXy(r, c);
        mv.push(Math.round(500 / (1 + (Math.hypot(x - P[0], y - P[1]) / 18) ** 2) ** 2));
      }
    return `F,${ms},${mv.join(",")}`;
  };
  const dark = (ms: number) => `F,${ms},${Array(77).fill(0).join(",")}`;

  it("49.7일에 F의 ms가 0으로 돌아도 재시작이 아니다: 큐브 · 두드림이 그대로 간다", () => {
    const outs: Out[] = [];
    let restarts = 0;
    const r = createRunner(
      (o) => outs.push(o),
      {},
      () => restarts++,
    );
    const base = 2 ** 32 - 10_000;
    r.line(0, "H,1.0,aa:bb:cc:dd:ee:ff,0,0,0,0,0,0,0");
    r.line(0, dark(base));
    r.line(10, C);
    r.line(20, "E,1,1,placed");
    for (let k = 1; k <= 400; k++) r.line(k * 50, lit((base + k * 50) % 2 ** 32));
    expect(restarts).toBe(0);
    expect(r.cubes()).toEqual([expect.objectContaining({ id, link: "up", xy: expect.any(Array) })]);
    r.line(20_010, "E,1,2,tap2");
    expect(outs).toContainEqual({ to: "core", type: "tap", payload: { id } });
    expect(outs.filter((o) => o.to === "pad" && o.line === "hello\n")).toHaveLength(0);
  });

  it("진짜 재시작(F의 ms가 뒤로 가고 받은 시각 간격과 안 맞음)이면 시계 상태를 새로 만들고 hello를 다시 보낸다", () => {
    const outs: Out[] = [];
    let restarts = 0;
    const r = createRunner(
      (o) => outs.push(o),
      {},
      () => restarts++,
    );
    r.line(0, "H,1.0,aa:bb:cc:dd:ee:ff,0,0,0,0,0,0,0");
    r.line(0, dark(2 ** 32 - 1000)); // 넘어가기 1 s 전에 다시 켜짐
    r.line(10, C);
    r.line(3000, dark(800));
    expect(restarts).toBe(1);
    expect(outs.filter((o) => o.to === "pad" && o.line === "hello\n")).toHaveLength(1);
    expect(r.cubes()).toEqual([]);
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
