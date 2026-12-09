import { describe, expect, it } from "vitest";
import { createIdentity, type Out } from "../src/identity";
import { cubeId } from "../src/lines";
import { createTracker, sensorXy } from "../src/tracker";

function synth(xys: [number, number][], peak = 500): number[] {
  const mv: number[] = [];
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 11; c++) {
      const [sx, sy] = sensorXy(r, c);
      let v = 0;
      for (const [x, y] of xys) v += peak / (1 + (Math.hypot(sx - x, sy - y) / 18) ** 2) ** 2;
      mv.push(v);
    }
  return mv;
}

const mac = (slot: number) => `AA:BB:CC:DD:E${slot}:F${slot}`;
const idOf = (slot: number) => cubeId(mac(slot));
type Xy = [number, number];
const P1: Xy = sensorXy(2, 2);
const P2: Xy = sensorXy(4, 8);
const P3: Xy = sensorXy(1, 9);

// 합성 패드: 켜진 빛을 50 ms마다 F 줄로 만들고, ident 줄을 받으면(identDelay 뒤) 그 슬롯 빛을 잠깐 끈다
class Sim {
  t = 0;
  id = createIdentity(createTracker());
  lights = new Map<number, { xy: Xy; darkFrom: number; darkUntil: number }>();
  outs: Out[] = [];
  seq = new Map<number, number>();
  // initial: 첫 프레임에 이미 켜진 빛(패드 재시작 · USB 다시 꽂음 · pad-usb 다시 켬)
  constructor(
    public identDelay = 0,
    initial: [number, Xy][] = [],
  ) {
    for (const [slot, xy] of initial) this.light(slot, xy);
    this.feed(this.id.frame(0, synth(initial.map(([, xy]) => xy))));
  }
  feed(o: Out[]) {
    for (const x of o) {
      this.outs.push(x);
      const m = x.to === "pad" ? /^ident,(\d),(\d+)/.exec(x.line) : null;
      if (m) {
        const l = this.lights.get(Number(m[1]));
        if (l) {
          l.darkFrom = this.t + this.identDelay;
          l.darkUntil = l.darkFrom + Number(m[2]);
        }
      }
    }
  }
  link(slot: number, macOf = slot) {
    this.feed(this.id.link(slot, mac(macOf), this.t));
  }
  ev(slot: number, ev: string) {
    const n = (this.seq.get(slot) ?? 0) + 1;
    this.seq.set(slot, n);
    this.feed(this.id.event(slot, n, ev, this.t));
  }
  light(slot: number, xy: Xy | null) {
    if (xy) this.lights.set(slot, { xy, darkFrom: 0, darkUntil: 0 });
    else this.lights.delete(slot);
  }
  run(ms: number) {
    for (let e = this.t + ms; this.t < e;) {
      this.t += 50;
      const xs = [...this.lights.values()]
        .filter((l) => !(this.t >= l.darkFrom && this.t < l.darkUntil))
        .map((l) => l.xy);
      this.feed(this.id.frame(this.t, synth(xs)));
    }
  }
  cubes() {
    return this.outs.filter((x) => x.to === "core" && x.type === "cube") as Extract<Out, { type: "cube" }>[];
  }
  pad() {
    return this.outs.filter((x) => x.to === "pad").map((x) => (x as { line: string }).line);
  }
}
const near = (a: Xy | null, b: Xy) => a !== null && Math.hypot(a[0] - b[0], a[1] - b[1]) < 2;

describe("하나 놓기", () => {
  it("placed 뒤 0.3 s에 빛 → ack 줄 + cube{id, xy}", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.run(300);
    s.light(1, P1);
    s.run(1000);
    expect(s.pad()).toContain("ack,1\n");
    const c = s.cubes();
    expect(c).toHaveLength(1);
    expect(c[0]!.payload.id).toBe(idOf(1));
    expect(near(c[0]!.payload.xy, P1)).toBe(true);
    expect(s.id.seated(1)).toBe(idOf(1));
  });

  it("센서 하나에 가만히 놓인 큐브는 이웃 잡음으로 이동을 보내지 않고, 다음 칸으로 밀면 바로 보낸다", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    const light = (column: number, noise: number) => {
      const mv = Array<number>(77).fill(0);
      mv[3 * 11 + column] = 1810;
      mv[3 * 11 + column - 1] = noise;
      mv[3 * 11 + column + 1] = Math.max(0, 20 - noise);
      s.feed(s.id.frame((s.t += 50), mv));
    };
    for (let i = 0; i < 60; i++) light(5, i % 2 ? 2 : 18);
    light(5, 56); // 실측한 빈 센서의 잡음 최댓값
    expect(s.cubes()).toHaveLength(1);
    expect(near(s.cubes()[0]!.payload.xy, sensorXy(3, 5))).toBe(true);
    light(6, 8);
    expect(s.cubes()).toHaveLength(2);
    expect(near(s.cubes()[1]!.payload.xy, sensorXy(3, 6))).toBe(true);
  });

  it("넓은 빛 양옆에 40 mV의 교번 잡음이 있어도 정지하고, 천천히 밀면 두 프레임 안에 따라간다", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1000);
    for (let i = 0; i < 60; i++) {
      const mv = synth([P1]);
      const noise = i % 2 ? -40 : 40;
      mv[2 * 11 + 1] += noise;
      mv[2 * 11 + 3] -= noise;
      s.feed(s.id.frame((s.t += 50), mv));
    }
    expect(s.cubes()).toHaveLength(1);
    for (const dx of [3, 6]) {
      s.light(1, [P1[0] + dx, P1[1]]);
      s.run(50);
    }
    expect(near(s.cubes().at(-1)!.payload.xy, [P1[0] + 6, P1[1]])).toBe(true);
  });

  it("책상: placed만, 빛 없음 → core 메시지 없음", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.run(4000);
    expect(s.cubes()).toHaveLength(0);
    expect(s.id.seated(1)).toBeNull();
  });
});

describe("늦게 연결", () => {
  it("빛 뒤 2 s에 placed → ident 줄, 빛이 꺼졌다 켜지면 ack + cube", () => {
    const s = new Sim();
    s.link(1);
    s.run(100);
    s.light(1, P1);
    s.run(2000);
    s.ev(1, "placed");
    s.run(3000);
    expect(s.pad().some((l) => l.startsWith("ident,1,200"))).toBe(true);
    expect(s.pad()).toContain("ack,1\n");
    const c = s.cubes();
    expect(c).toHaveLength(1);
    expect(near(c[0]!.payload.xy, P1)).toBe(true);
  });
});

describe("둘 동시 놓기", () => {
  it.each([false, true])("이웃 빛이 식별 전에 한 프레임 끊겨도 자리가 바뀌지 않는다 (시작부터 켜짐 %s)", (initial) => {
    const s = new Sim(
      450,
      initial
        ? [
            [1, P1],
            [2, P2],
          ]
        : [],
    );
    for (const slot of [1, 2]) {
      s.link(slot);
      s.ev(slot, "placed");
    }
    s.light(1, P1);
    s.light(2, P2);
    s.run(600);
    expect(s.pad()).toContain("ident,1,200\n");
    s.light(2, null);
    s.run(50);
    s.light(2, P2);
    s.run(50);
    expect(s.cubes()).toHaveLength(0);
    s.run(2500);
    const placed = new Map(s.cubes().map((c) => [c.payload.id, c.payload.xy]));
    expect(near(placed.get(idOf(1)) ?? null, P1)).toBe(true);
    expect(near(placed.get(idOf(2)) ?? null, P2)).toBe(true);
  });

  it("식별 끝나기 전 cube 메시지 없음, 끝나면 각자 맞는 자리", () => {
    const s = new Sim();
    s.link(1);
    s.link(2);
    s.ev(1, "placed");
    s.ev(2, "placed");
    s.run(100);
    // 슬롯 순서와 빛 자리 순서를 일부러 엇갈리게
    s.light(2, P1);
    s.light(1, P2);
    let first = -1;
    for (let i = 0; i < 60 && s.cubes().length === 0; i++) {
      s.run(50);
      if (first < 0 && s.pad().some((l) => l.startsWith("ident"))) first = s.t;
    }
    expect(first).toBeGreaterThan(0);
    expect(s.cubes().length).toBeGreaterThan(0);
    s.run(3000);
    const last = new Map(s.cubes().map((c) => [c.payload.id, c.payload.xy]));
    expect(near(last.get(idOf(1)) ?? null, P2)).toBe(true);
    expect(near(last.get(idOf(2)) ?? null, P1)).toBe(true);
    // 첫 cube 메시지는 첫 ident 줄(그리고 0.6 s) 뒤에만 나온다
    expect(s.cubes().every((c) => c.payload.xy !== null)).toBe(true);
  });

  // 창은 증거가 모이면 일찍 닫히므로(검토 4차), 꺼 둔 200 ms가 지나 빛이 돌아오기 전까지만 조용함을 본다
  it("식별 줄이 나가고 빛이 꺼졌다 돌아오기 전에는 cube 메시지가 없다", () => {
    const s = new Sim(300);
    s.link(1);
    s.link(2);
    s.ev(1, "placed");
    s.ev(2, "placed");
    s.run(100);
    s.light(1, P1);
    s.light(2, P2);
    while (!s.pad().some((l) => l.startsWith("ident"))) s.run(50);
    expect(s.cubes()).toHaveLength(0);
    s.run(450);
    expect(s.cubes()).toHaveLength(0);
    s.run(500);
    expect(s.cubes()).toHaveLength(1);
  });

  it("사건 순서 24가지 모두 A·B가 맞는 자리, 확정 전 cube 메시지 없음", () => {
    const steps = ["pA", "pB", "lA", "lB"];
    const perms = (a: string[]): string[][] =>
      a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
    for (const order of perms(steps)) {
      const s = new Sim();
      s.link(1);
      s.link(2);
      for (const st of order) {
        if (st === "pA") s.ev(1, "placed");
        if (st === "pB") s.ev(2, "placed");
        if (st === "lA") s.light(1, P1);
        if (st === "lB") s.light(2, P2);
        s.run(50);
      }
      s.run(4000);
      const last = new Map(s.cubes().map((c) => [c.payload.id, c.payload.xy]));
      expect(near(last.get(idOf(1)) ?? null, P1), order.join()).toBe(true);
      expect(near(last.get(idOf(2)) ?? null, P2), order.join()).toBe(true);
      // 첫 cube 메시지보다 ident 줄이 먼저
      const firstCube = s.outs.findIndex((x) => x.to === "core" && x.type === "cube");
      const firstIdent = s.outs.findIndex((x) => x.to === "pad" && x.line.startsWith("ident"));
      expect(firstIdent, order.join()).toBeGreaterThanOrEqual(0);
      expect(firstIdent, order.join()).toBeLessThan(firstCube);
    }
  });

  it("식별 중 빛을 끈 큐브가 그 슬롯: 셋 동시", () => {
    const s = new Sim();
    for (const n of [1, 2, 3]) {
      s.link(n);
      s.ev(n, "placed");
    }
    s.run(50);
    s.light(3, P1);
    s.light(1, P2);
    s.light(2, P3);
    s.run(6000);
    const last = new Map(s.cubes().map((c) => [c.payload.id, c.payload.xy]));
    expect(near(last.get(idOf(3)) ?? null, P1)).toBe(true);
    expect(near(last.get(idOf(1)) ?? null, P2)).toBe(true);
    expect(near(last.get(idOf(2)) ?? null, P3)).toBe(true);
  });
});

describe("stats", () => {
  it("seq 3 → 5 → missed 1", () => {
    const id = createIdentity(createTracker());
    id.link(1, mac(1), 0);
    id.event(1, 3, "tap2", 10);
    id.event(1, 5, "tap2", 20);
    expect(id.stats()).toEqual([{ slot: 1, events: 2, missed: 1 }]);
  });
  it("B 줄 순번도 E · D와 같은 셈에 들어가 빠진 수를 바로 센다", () => {
    const id = createIdentity(createTracker());
    id.link(1, mac(1), 0);
    id.event(1, 1, "tap2", 10);
    id.battery(1, 2, 42, 0);
    id.dial(1, 3, 1, 20);
    expect(id.stats()).toEqual([{ slot: 1, events: 3, missed: 0 }]);
    id.battery(1, 5, 42, 0);
    expect(id.stats()).toEqual([{ slot: 1, events: 4, missed: 1 }]);
  });
});

describe("순번(seq)", () => {
  it("uint8이 255 → 0으로 넘어가도 빠짐이 아니고, 건너뛴 만큼만 센다", () => {
    const id = createIdentity(createTracker());
    id.link(1, mac(1), 0);
    id.event(1, 254, "tap3", 0);
    id.dial(1, 255, 1, 0);
    id.battery(1, 0, 40, 0);
    id.event(1, 1, "tap3", 0);
    expect(id.stats()).toEqual([{ slot: 1, events: 4, missed: 0 }]);
    id.event(1, 250, "tap3", 0);
    id.event(1, 2, "tap3", 0); // 251..255, 0, 1이 빠짐
    expect(id.stats()).toEqual([{ slot: 1, events: 6, missed: 248 + 7 }]);
  });

  it("A 줄의 순번도 같은 셈에 든다", () => {
    const id = createIdentity(createTracker());
    id.link(1, mac(1), 0);
    id.event(1, 1, "tap3", 0);
    id.accel(1, 2);
    id.accel(1, 4);
    expect(id.stats()).toEqual([{ slot: 1, events: 3, missed: 1 }]);
  });

  it("같은 순번의 E · D 줄이 또 오면 한 번만 처리한다(두 번 두드림이 두 번 바뀌지 않게)", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1000);
    s.feed(s.id.event(1, 7, "tap2", s.t));
    s.feed(s.id.event(1, 7, "tap2", s.t));
    s.feed(s.id.dial(1, 8, 1, s.t));
    s.feed(s.id.dial(1, 8, 1, s.t));
    const core = s.outs.filter((x) => x.to === "core" && (x.type === "tap" || x.type === "dial"));
    expect(core.map((x) => x.type)).toEqual(["tap", "dial"]);
    expect(s.id.stats()).toEqual([{ slot: 1, events: 3, missed: 5 }]); // placed(1) 뒤 2..6 빠짐, 중복은 사건이 아니다
  });
});

describe("식별 중 빛 사라짐", () => {
  it("놓인 채 C down → C up + placed → ident로 같은 자리, xy: null 없음", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1500);
    expect(s.id.seated(1)).toBe(idOf(1));
    s.feed(s.id.link(1, null, s.t));
    s.run(500);
    s.link(2, 1); // 같은 큐브가 다른 슬롯으로 다시 붙음
    s.ev(2, "placed");
    s.light(2, P1);
    s.lights.delete(1);
    s.run(3000);
    expect(s.cubes().some((c) => c.payload.xy === null)).toBe(false);
    expect(s.pad().some((l) => l.startsWith("ident,2,200"))).toBe(true);
    expect(near(s.cubes().at(-1)!.payload.xy, P1)).toBe(true);
    expect(s.id.cubes().find((c) => c.id === idOf(1))?.xy).not.toBeNull();
  });

  it("식별으로 끈 빛이 사라져도 xy: null을 보내지 않는다", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1500);
    s.feed(s.id.link(1, null, s.t));
    s.run(200);
    s.link(1);
    s.ev(1, "placed");
    s.run(3000);
    expect(s.pad().some((l) => l.startsWith("ident,1"))).toBe(true);
    expect(s.cubes().some((c) => c.payload.xy === null)).toBe(false);
  });
});

describe("들기와 빼기", () => {
  function seatedOne() {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1500);
    return s;
  }

  it("살짝 들기: removed 뒤 빛 그대로 → lifted, 다시 placed → cube{xy}", () => {
    const s = seatedOne();
    const n = s.cubes().length;
    s.ev(1, "removed");
    s.run(200);
    expect(
      s
        .cubes()
        .slice(n)
        .map((c) => c.payload.lifted),
    ).toEqual([true]);
    s.ev(1, "placed");
    const after = s.cubes().at(-1)!;
    expect(after.payload.lifted).toBeUndefined();
    expect(near(after.payload.xy, P1)).toBe(true);
  });

  it("밖으로 빼기: removed + 빛 사라짐 → unlink 줄 + cube{xy: null}", () => {
    const s = seatedOne();
    s.ev(1, "removed");
    s.light(1, null);
    s.run(400);
    expect(s.pad()).toContain("unlink,1\n");
    expect(s.cubes().at(-1)!.payload.xy).toBeNull();
    expect(s.id.seated(1)).toBeNull();
  });

  it("빛 사라짐 + S1 눌림 → 기다림, 1.5 s 안 새 빛이면 그 자리", () => {
    const s = seatedOne();
    const n = s.cubes().length;
    s.light(1, null);
    s.run(500);
    s.light(1, P2);
    s.run(1500);
    const m = s.cubes().slice(n);
    expect(m.some((c) => c.payload.xy === null)).toBe(false);
    expect(near(m.at(-1)!.payload.xy, P2)).toBe(true);
  });

  it("2 mm 넘게 움직일 때만 cube", () => {
    const s = seatedOne();
    const n = s.cubes().length;
    s.light(1, [P1[0] + 1, P1[1]]);
    s.run(200);
    expect(s.cubes()).toHaveLength(n);
    s.light(1, [P1[0] + 8, P1[1]]);
    s.run(200);
    expect(s.cubes().length).toBeGreaterThan(n);
  });
});

describe("붙었다 떨어짐", () => {
  it("한 빛으로 합쳐졌다 떨어지면 둘 다 ident, 합쳐진 동안 xy: null 없음", () => {
    const s = new Sim();
    const A: Xy = [60, 60];
    const B: Xy = [130, 60];
    s.link(1);
    s.link(2);
    s.ev(1, "placed");
    s.light(1, A);
    s.run(1500);
    s.ev(2, "placed");
    s.light(2, B);
    s.run(1500);
    expect(s.id.seated(1)).toBe(idOf(1));
    expect(s.id.seated(2)).toBe(idOf(2));
    const identBefore = s.pad().filter((l) => l.startsWith("ident")).length;
    // B가 A 쪽으로 걸어와 한 빛이 되도록 가까이 붙인다
    for (let x = 130; x > 85; x -= 15) {
      s.light(2, [x, 60]);
      s.run(50);
    }
    s.light(2, [75, 60]);
    s.run(1000);
    expect(s.cubes().some((c) => c.payload.xy === null)).toBe(false);
    // 다시 떨어짐
    s.light(1, [50, 60]);
    s.light(2, [110, 60]);
    s.run(5000);
    const idents = s
      .pad()
      .filter((l) => l.startsWith("ident"))
      .slice(identBefore);
    expect(idents.some((l) => l.startsWith("ident,1"))).toBe(true);
    expect(idents.some((l) => l.startsWith("ident,2"))).toBe(true);
    expect(s.cubes().some((c) => c.payload.xy === null)).toBe(false);
    expect(s.id.seated(1)).toBe(idOf(1));
    expect(s.id.seated(2)).toBe(idOf(2));
    const last = new Map(s.cubes().map((c) => [c.payload.id, c.payload.xy]));
    expect(near(last.get(idOf(1)) ?? null, [50, 60])).toBe(true);
    expect(near(last.get(idOf(2)) ?? null, [110, 60])).toBe(true);
  });
});

describe("사건과 전지", () => {
  function one() {
    const s = new Sim();
    s.link(1);
    return s;
  }

  it("자리 안 잡은 큐브의 D·tap3 → 없음, 자리 잡은 큐브 → dial{level}·tap3", () => {
    const s = one();
    const core = () => s.outs.filter((x) => x.to === "core" && (x.type === "dial" || x.type === "tap3"));
    // 펌웨어는 E · D · B가 한 순번을 같이 쓴다: Sim.ev의 순번(1, 2, 3)과 겹치지 않게 둔다
    s.feed(s.id.dial(1, 101, 1, s.t));
    s.ev(1, "tap3");
    expect(core()).toEqual([]);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1500);
    s.feed(s.id.dial(1, 102, 2, s.t));
    s.feed(s.id.dial(1, 103, 0, s.t));
    s.ev(1, "tap3");
    expect(core().map((x) => [x.type, (x as { payload: object }).payload])).toEqual([
      ["dial", { id: idOf(1), level: 2 }],
      ["dial", { id: idOf(1), level: 0 }],
      ["tap3", { id: idOf(1) }],
    ]);
  });

  it("자리 잡은 큐브의 tap1 → core tap1, 자리 없으면 없음", () => {
    const s = one();
    const taps = () => s.outs.filter((x) => x.to === "core" && x.type === "tap1");
    s.ev(1, "tap1");
    expect(taps()).toEqual([]);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1500);
    s.ev(1, "tap1");
    expect(taps()).toEqual([{ to: "core", type: "tap1", payload: { id: idOf(1) } }]);
  });

  it("lowbatt · sleep · dock → diag", () => {
    const s = one();
    s.ev(1, "lowbatt");
    s.ev(1, "sleep");
    s.ev(1, "dock");
    const d = s.outs.filter((x) => x.to === "core" && x.type === "diag") as Extract<Out, { type: "diag" }>[];
    expect(d[0]!.payload).toMatchObject({ id: idOf(1), lowVolt: true });
    expect(d[1]!.payload).toMatchObject({ asleep: true });
    expect(d[2]!.payload).toMatchObject({ docked: true, charging: true });
    expect(s.id.cubes()[0]).toMatchObject({ lowVolt: true, asleep: true, docked: true, link: "up" });
  });

  it("diag는 늘 그 큐브의 표시를 모두 싣는다: 저전압 뒤 B 줄 · 도크 뒤 잠듦이 앞 표시를 지우지 않는다", () => {
    const s = one();
    const last = () =>
      (s.outs.filter((x) => x.to === "core" && x.type === "diag").at(-1) as Extract<Out, { type: "diag" }>).payload;
    s.ev(1, "lowbatt");
    s.feed(s.id.battery(1, 50, 3, 0));
    expect(last()).toEqual({ id: idOf(1), rssi: null, battPct: 3, lowVolt: true });
    const t = new Sim();
    t.link(1);
    t.ev(1, "dock");
    t.ev(1, "sleep");
    const d = t.outs.filter((x) => x.to === "core" && x.type === "diag").at(-1) as Extract<Out, { type: "diag" }>;
    expect(d.payload).toEqual({ id: idOf(1), rssi: null, battPct: null, docked: true, charging: true, asleep: true });
  });

  it("B 줄의 %를 그대로 battPct로, 상태 1(도크)이면 docked · charging", () => {
    const s = one();
    let seq = 1;
    const d = (pct: number, state: 0 | 1 | 2) =>
      (s.id.battery(1, seq++, pct, state)[0] as Extract<Out, { type: "diag" }>).payload;
    expect(d(42, 0)).toEqual({ id: idOf(1), rssi: null, battPct: 42 });
    expect(d(88, 1)).toEqual({ id: idOf(1), rssi: null, battPct: 88, docked: true, charging: true });
    expect(s.id.cubes()[0]).toMatchObject({ battPct: 88, docked: true, charging: true });
    expect(d(90, 2)).toEqual({ id: idOf(1), rssi: null, battPct: 90 });
    expect(s.id.cubes()[0]!.docked).toBeUndefined();
  });
});

describe("책상 큐브 식별 · 합쳐짐 · 늦은 연결", () => {
  const first = (s: Sim, slot: number) => s.cubes().find((c) => c.payload.id === idOf(slot) && c.payload.xy !== null);

  it("책상 큐브가 식별하는 사이 다른 큐브를 놓아도 그 빛을 가져가지 않는다", () => {
    const s = new Sim();
    s.link(1);
    s.link(2);
    s.ev(1, "placed");
    s.run(1550);
    s.ev(2, "placed");
    s.light(2, P2);
    s.run(1000);
    expect(first(s, 1)).toBeUndefined();
  });

  it("책상 큐브가 있어도 둘을 0.5 s 간격으로 놓으면 각자 맞는 자리", () => {
    const s = new Sim();
    s.link(1);
    s.link(3);
    s.link(4);
    s.ev(1, "placed");
    s.run(4000);
    s.ev(3, "placed");
    s.light(3, P1);
    s.run(500);
    s.ev(4, "placed");
    s.light(4, P2);
    s.run(6000);
    expect(first(s, 1)).toBeUndefined();
    const last = new Map(s.cubes().map((c) => [c.payload.id, c.payload.xy]));
    expect(near(last.get(idOf(3)) ?? null, P1)).toBe(true);
    expect(near(last.get(idOf(4)) ?? null, P2)).toBe(true);
  });

  it("이웃 곁에서 빛이 사라져도 합쳐진 게 아니면 이웃은 자리를 지키고 3 s 뒤 null", () => {
    const s = new Sim();
    s.link(1);
    s.link(2);
    s.ev(1, "placed");
    s.light(1, [60, 60]);
    s.run(1500);
    s.ev(2, "placed");
    s.light(2, [110, 60]);
    s.run(1500);
    s.light(1, null);
    s.run(300);
    expect(s.id.seated(2)).toBe(idOf(2));
    s.run(3000);
    expect(s.cubes().some((c) => c.payload.id === idOf(1) && c.payload.xy === null)).toBe(true);
    expect(s.id.seated(2)).toBe(idOf(2));
  });

  it("합쳐진 둘 중 하나를 살짝 들어도(빛 그대로) xy: null을 보내지 않는다", () => {
    const s = new Sim();
    s.link(1);
    s.link(2);
    s.ev(1, "placed");
    s.light(1, [60, 60]);
    s.run(1500);
    s.ev(2, "placed");
    s.light(2, [130, 60]);
    s.run(1500);
    for (let x = 130; x > 85; x -= 15) {
      s.light(2, [x, 60]);
      s.run(50);
    }
    s.light(2, [75, 60]);
    s.run(1000);
    s.ev(2, "removed");
    s.run(300);
    expect(s.cubes().some((c) => c.payload.xy === null)).toBe(false);
    expect(s.pad()).not.toContain("unlink,2\n");
  });

  it("다시 붙은 큐브를 식별 전에 살짝 들어도 null 뒤 xy가 되풀이되지 않는다", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1500);
    s.feed(s.id.link(1, null, s.t));
    s.run(500);
    s.link(1);
    s.ev(1, "placed");
    s.run(100);
    s.ev(1, "removed");
    s.run(300);
    expect(s.cubes().some((c) => c.payload.xy === null)).toBe(false);
  });

  it("ident 줄이 650 ms 늦게 먹어도 다시 시도해 결국 자리를 잡는다", () => {
    const s = new Sim(650);
    s.link(1);
    s.run(100);
    s.light(1, P1);
    s.run(2000);
    s.ev(1, "placed");
    s.run(15000);
    expect(s.id.seated(1)).toBe(idOf(1));
    expect(s.cubes().some((c) => c.payload.xy === null)).toBe(false);
  });

  it("늦게 연결되는 큐브의 빛이 책상 큐브 식별 창에 나타나도 가져가지 않는다", () => {
    const s = new Sim();
    s.link(1);
    s.link(3);
    s.ev(1, "placed");
    s.run(8000);
    s.ev(3, "placed");
    s.light(3, P1);
    s.run(1000);
    s.light(4, P2);
    s.run(1500);
    s.link(4);
    s.ev(4, "placed");
    s.run(6000);
    expect(first(s, 1)).toBeUndefined();
    expect(near(s.cubes().findLast((c) => c.payload.id === idOf(4))?.payload.xy ?? null, P2)).toBe(true);
  });

  for (const lag of [100, 200, 300])
    for (const at of [1500, 1700, 1900, 2000])
      it(`placed가 빛보다 ${lag} ms 늦고 빛이 +${at} ms에 나타나도 책상 큐브가 가져가지 않는다`, () => {
        const s = new Sim();
        s.link(1);
        s.link(3);
        s.link(4);
        s.ev(1, "placed");
        s.run(8000);
        s.ev(3, "placed");
        s.light(3, P1);
        s.run(at);
        s.light(4, P2);
        s.run(lag);
        s.ev(4, "placed");
        s.run(6000);
        expect(first(s, 1)).toBeUndefined();
        expect(near(s.cubes().findLast((c) => c.payload.id === idOf(4))?.payload.xy ?? null, P2)).toBe(true);
      });

  for (const lag of [100, 300])
    it(`책상 큐브의 첫 식별 중 B의 빛이 +1.9 s, placed가 ${lag} ms 늦어도 가져가지 않는다`, () => {
      const s = new Sim();
      s.link(1);
      s.link(2);
      s.ev(1, "placed");
      s.run(1900);
      s.light(2, P2);
      s.run(lag);
      s.ev(2, "placed");
      s.run(5000);
      expect(first(s, 1)).toBeUndefined();
      expect(near(s.cubes().findLast((c) => c.payload.id === idOf(2))?.payload.xy ?? null, P2)).toBe(true);
    });

  for (const liftAt of [2300, 2400, 2500, 2600, 2700])
    it(`아직 연결 안 된 B를 A의 확인 식별 중 +${liftAt} ms에 들어내도 A가 가져가지 않는다`, () => {
      const s = new Sim();
      s.link(1);
      s.ev(1, "placed");
      s.run(1900);
      s.light(2, P2);
      s.run(liftAt - 1900);
      s.light(2, null);
      s.run(4000);
      expect(first(s, 1)).toBeUndefined();
    });

  it("연결된 B의 placed가 늦고 확인 식별 중 removed + 들어냄 → A가 가져가지 않는다", () => {
    const s = new Sim();
    s.link(1);
    s.link(2);
    s.ev(1, "placed");
    s.run(1900);
    s.light(2, P2);
    s.run(300);
    s.ev(2, "placed");
    s.run(200);
    s.ev(2, "removed");
    s.light(2, null);
    s.run(4000);
    expect(first(s, 1)).toBeUndefined();
  });

  for (const delay of [0, 300, 500, 550, 600, 650, 700, 800, 1000])
    it(`둘을 같이 놓고 ident가 ${delay} ms 늦게 먹어도 바뀌지 않는다`, () => {
      const s = new Sim(delay);
      s.link(1);
      s.link(2);
      s.ev(1, "placed");
      s.ev(2, "placed");
      s.run(50);
      s.light(1, P1);
      s.light(2, P2);
      s.run(10000);
      const wrong = s
        .cubes()
        .some(
          (c) =>
            (c.payload.id === idOf(1) && near(c.payload.xy, P2)) ||
            (c.payload.id === idOf(2) && near(c.payload.xy, P1)),
        );
      expect(wrong).toBe(false);
      expect(s.id.seated(1)).toBe(idOf(1));
      expect(s.id.seated(2)).toBe(idOf(2));
    });

  // 큐브 펌웨어 흉내: S1이 눌리고 5 s 안에 ack가 없으면 적외선을 끄고, ack가 와야 다시 켠다
  function firmware(linkAt: number, bleMs: number) {
    const id = createIdentity(createTracker());
    const offs: [number, number][] = [];
    let ackAt = Infinity;
    let t = 0;
    const feed = (o: Out[]) => {
      for (const x of o) {
        if (x.to !== "pad") continue;
        const m = /^ident,1,(\d+)/.exec(x.line);
        if (m) offs.push([t + bleMs, t + bleMs + Number(m[1])]);
        if (x.line.startsWith("ack")) ackAt = Math.min(ackAt, t + bleMs);
      }
    };
    feed(id.frame(0, synth([])));
    for (t = 50; t <= 15000; t += 50) {
      if (t === linkAt) {
        feed(id.link(1, mac(1), t));
        feed(id.event(1, 1, "placed", t));
      }
      const desk = t > 5000 && t < ackAt;
      const on = t >= 100 && !offs.some(([a, b]) => t >= a && t < b) && !desk;
      feed(id.frame(t, synth(on ? [P1] : [])));
    }
    return id.seated(1);
  }
  for (const bleMs of [30, 150])
    for (const linkAt of [1500, 2000, 2300, 2500, 2800, 3000])
      it(`놓고 ${linkAt} ms 뒤 연결(BLE ${bleMs} ms)돼도 5 s 안에 ack를 받아 자리를 잡는다`, () => {
        expect(firmware(linkAt, bleMs)).toBe(idOf(1));
      });

  // 같은 펌웨어 흉내로, 낮은 슬롯에 책상 큐브 A가 있고 B를 10 s에 놓은 뒤 늦게 연결
  function deskThenLate(linkAt: number, bleMs: number) {
    const id = createIdentity(createTracker());
    const offs: [number, number][] = [];
    let ackAt = Infinity;
    let t = 0;
    const outs: Out[] = [];
    const feed = (o: Out[]) => {
      for (const x of o) {
        outs.push(x);
        if (x.to !== "pad") continue;
        const m = /^ident,2,(\d+)/.exec(x.line);
        if (m) offs.push([t + bleMs, t + bleMs + Number(m[1])]);
        if (x.line.startsWith("ack,2")) ackAt = Math.min(ackAt, t + bleMs);
      }
    };
    feed(id.frame(0, synth([])));
    for (t = 50; t <= 20000; t += 50) {
      if (t === 50) {
        feed(id.link(1, mac(1), t));
        feed(id.event(1, 1, "placed", t));
      }
      if (t === 10000 + linkAt) {
        feed(id.link(2, mac(2), t));
        feed(id.event(2, 1, "placed", t));
      }
      const desk = t > 15000 && t < ackAt;
      const on = t >= 10000 && !offs.some(([a, b]) => t >= a && t < b) && !desk;
      feed(id.frame(t, synth(on ? [P2] : [])));
    }
    const a = outs.some((x) => x.to === "core" && x.type === "cube" && x.payload.id === idOf(1) && x.payload.xy);
    return { a, b: id.seated(2) };
  }
  for (const bleMs of [30, 150])
    for (const linkAt of [1500, 2000, 2500, 3000])
      it(`낮은 슬롯 책상 큐브가 있어도 ${linkAt} ms 늦게 연결된 B(BLE ${bleMs} ms)가 자리를 잡는다`, () => {
        expect(deskThenLate(linkAt, bleMs)).toEqual({ a: false, b: idOf(2) });
      });

  for (const dAt of [12400, 12600, 12800, 13000, 13200, 13500])
    it(`오래전 배경이 된 자리에 연결 안 된 D를 ${dAt} ms에 놓아도 책상 큐브가 가져가지 않는다`, () => {
      const s = new Sim();
      s.run(50);
      s.light(9, P2); // 연결되지 않는 X: 배경이 되었다가 3 s에 치움
      s.run(2950);
      s.light(9, null);
      s.run(1000);
      s.link(1);
      s.ev(1, "placed"); // A는 책상
      s.run(8000);
      s.link(3);
      s.light(3, P1);
      s.ev(3, "placed");
      s.run(dAt - 12000);
      s.light(4, P2);
      s.run(2000);
      s.link(4);
      s.ev(4, "placed");
      s.run(5000);
      expect(s.cubes().some((c) => c.payload.id === idOf(1) && c.payload.xy !== null)).toBe(false);
      expect(s.id.seated(4)).toBe(idOf(4));
    });

  for (const liftAt of [400, 700, 1000, 1500, 2000])
    it(`연결 끊긴 D를 C가 놓인 ${liftAt} ms 뒤 들어내도 책상 큐브가 가져가지 않는다`, () => {
      const s = new Sim();
      s.link(1);
      s.link(3);
      s.link(4);
      s.ev(4, "placed");
      s.light(4, P3);
      s.run(1500);
      s.feed(s.id.link(4, null, s.t));
      s.ev(1, "placed");
      s.run(8000);
      s.ev(3, "placed");
      s.light(3, P1);
      s.run(liftAt);
      s.light(4, null);
      s.run(5000);
      expect(first(s, 1)).toBeUndefined();
    });
});

describe("연결 전 빛 · 가장자리 밖 · 다시 붙기", () => {
  const first = (s: Sim, slot: number) => s.cubes().find((c) => c.payload.id === idOf(slot) && c.payload.xy !== null);

  for (const at of [300, 600, 1000, 1400])
    it(`책상 큐브 A가 놓인 ${at} ms 뒤 연결 전 B의 빛이 나타나도 A가 가져가지 않는다`, () => {
      const s = new Sim();
      s.link(1);
      s.ev(1, "placed"); // A: 책상
      s.run(at);
      s.light(2, P2); // B: 아직 무선 없음
      s.run(8000);
      expect(first(s, 1)).toBeUndefined();
      // B가 뒤늦게 붙어 놓임을 알리면 식별로 B 자리가 된다
      s.link(2);
      s.ev(2, "placed");
      s.run(6000);
      expect(first(s, 1)).toBeUndefined();
      expect(s.id.seated(2)).toBe(idOf(2));
      expect(near(first(s, 2)!.payload.xy, P2)).toBe(true);
    });

  it("빛을 잃은 순간(S1 눌림)의 다이얼 0도 core에 간다. 0이 아닌 단계는 자리 잡은 큐브만", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1000);
    expect(s.id.seated(1)).toBe(idOf(1));
    const dials = () =>
      s.outs.filter((x) => x.to === "core" && x.type === "dial").map((x) => (x as { payload: object }).payload);
    s.feed(s.id.dial(1, 10, 1, s.t));
    s.light(1, null); // 빛만 사라짐(합쳐짐 등): 자리를 잃는다
    s.run(200);
    expect(s.id.seated(1)).toBeNull();
    s.feed(s.id.dial(1, 11, 2, s.t)); // 누구 빛인지 모르는 동안 목록을 열거나 넘기지 않는다
    s.feed(s.id.dial(1, 12, 0, s.t));
    expect(dials()).toEqual([
      { id: idOf(1), level: 1 },
      { id: idOf(1), level: 0 },
    ]);
    s.feed(s.id.dial(5, 1, 0, s.t)); // 모르는 슬롯
    expect(dials()).toHaveLength(2);
  });

  for (const [label, lightFirst, gap] of [
    ["placed 뒤 100 ms", false, 100],
    ["placed 뒤 200 ms", false, 200],
    ["빛 뒤 100 ms에 placed", true, 100],
  ] as const)
    it(`${label}의 빛은 식별 없이 바로 짝짓는다`, () => {
      const s = new Sim();
      s.link(1);
      if (lightFirst) s.light(1, P1);
      else s.ev(1, "placed");
      s.run(gap);
      if (lightFirst) s.ev(1, "placed");
      else s.light(1, P1);
      s.run(1500);
      expect(s.id.seated(1)).toBe(idOf(1));
      expect(s.pad().some((l) => l.startsWith("ident"))).toBe(false);
    });

  // 놓인 큐브의 빛이 사라지고 S1은 눌린 채: 패드 가장자리 밖으로 밀렸거나(I5), 배터리가 다 돼 꺼졌다(lowbatt가 빠짐)
  function vanished() {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(1000);
    expect(s.id.seated(1)).toBe(idOf(1));
    const n = s.outs.length;
    s.light(1, null);
    return { s, after: () => s.outs.slice(n) };
  }
  const nulls = (o: Out[]) => o.filter((x) => x.to === "core" && x.type === "cube" && x.payload.xy === null);

  it("가장자리 밖으로 밀린 큐브(무선 그대로)는 3 s 뒤 unlink 줄과 xy: null", () => {
    const { s, after } = vanished();
    s.run(2500);
    expect(nulls(after())).toHaveLength(0);
    s.run(1000);
    expect(nulls(after())).toHaveLength(1);
    expect(
      after()
        .filter((x) => x.to === "pad")
        .map((x) => (x as { line: string }).line),
    ).toContain("unlink,1\n");
  });

  it("빛이 사라지고 2 s 뒤 무선도 끊기면(배터리 다 됨) 자리를 지키고, 다시 붙을 때 sync 전에 xy: null", () => {
    const { s, after } = vanished();
    s.run(2000);
    s.feed(s.id.link(1, null, s.t)); // 감시 시간 2 s 뒤 C,down
    s.run(5000);
    expect(nulls(after())).toHaveLength(0);
    expect(s.id.cubes()).toEqual([expect.objectContaining({ id: idOf(1), link: "down", xy: expect.any(Array) })]);
    // 충전 뒤 다시 붙음: 패드 위에 있지 않으니 자리를 비운 뒤 sync
    const n = s.outs.length;
    s.link(1);
    const o = s.outs.slice(n);
    expect(o.map((x) => (x.to === "core" ? x.type : "pad"))).toEqual(["cube", "sync"]);
    expect(nulls(o)).toHaveLength(1);
    // 다시 패드에 놓으면 식별로 자리를 잡는다
    s.ev(1, "placed");
    s.light(1, P2);
    s.run(3000);
    expect(s.id.seated(1)).toBe(idOf(1));
  });

  const PS: Xy[] = [P1, P2, P3, sensorXy(5, 3), sensorXy(3, 5), sensorXy(6, 9)];
  const seatedAt = (s: Sim, slot: number) =>
    s.cubes().find((c) => c.payload.id === idOf(slot) && c.payload.xy !== null)?.payload.xy ?? null;
  const idents = (s: Sim) => s.pad().filter((l) => l.startsWith("ident")).length;

  for (const n of [1, 3, 6])
    it(`첫 프레임에 빛이 있던 큐브 ${n}개가 1 s 간격으로 다시 붙으면 하나에 식별 한 번`, () => {
      const init = PS.slice(0, n).map((xy, i) => [i + 1, xy] as [number, Xy]);
      const s = new Sim(60, init);
      for (let i = 1; i <= n; i++) {
        s.run(i === 1 ? 300 : 1000);
        s.link(i);
        s.ev(i, "placed");
      }
      s.run(5000);
      for (const [slot, xy] of init) expect(near(seatedAt(s, slot), xy), `slot ${slot}`).toBe(true);
      expect(idents(s)).toBe(n);
      expect(s.cubes().some((c) => c.payload.xy === null)).toBe(false);
    });

  for (const n of [3, 6])
    it(`첫 프레임에 빛이 있던 큐브 ${n}개가 한꺼번에 placed여도 하나에 식별 한 번, ${n}개 × 1.2 s 안`, () => {
      const init = PS.slice(0, n).map((xy, i) => [i + 1, xy] as [number, Xy]);
      const s = new Sim(60, init);
      s.run(300);
      for (let i = 1; i <= n; i++) s.link(i);
      for (let i = 1; i <= n; i++) s.ev(i, "placed");
      s.run(n * 1200);
      for (const [slot, xy] of init) expect(near(seatedAt(s, slot), xy), `slot ${slot}`).toBe(true);
      expect(idents(s)).toBe(n);
    });
});

describe("주변광 · 합쳐져 밀림 · 식별 실패", () => {
  // 큐브가 아닌 밝은 자리(주변광, 넓게 퍼짐)를 더한 F 값
  const withAmbient = (xys: Xy[], amb: { xy: Xy; peak: number }) =>
    synth(xys).map((v, i) => {
      const [sx, sy] = sensorXy(Math.floor(i / 11), i % 11);
      return v + amb.peak / (1 + (Math.hypot(sx - amb.xy[0], sy - amb.xy[1]) / 40) ** 2);
    });

  for (const cAt of [300, 600, 900, 1200])
    it(`시작 때 주변광 자리 곁(25 mm)에 연결 안 된 C를 책상 큐브 D placed ${cAt} ms 뒤 놓아도 D가 가져가지 않는다`, () => {
      const id = createIdentity(createTracker());
      const amb = { xy: sensorXy(1, 9), peak: 300 };
      const C: Xy = [amb.xy[0] - 25, amb.xy[1]];
      const outs: Out[] = [];
      let t = 0;
      const feed = (o: Out[]) => outs.push(...o);
      feed(id.frame(0, withAmbient([], amb))); // pad-usb 시작: 주변광만
      for (; t < 2000;) feed(id.frame((t += 50), withAmbient([], amb)));
      feed(id.link(1, mac(1), t));
      feed(id.event(1, 1, "placed", t)); // D: 책상
      const t0 = t;
      for (; t < t0 + 6000;) feed(id.frame((t += 50), withAmbient(t >= t0 + cAt ? [C] : [], amb)));
      expect(outs.filter((o) => o.to === "core" && o.type === "cube" && o.payload.id === idOf(1))).toEqual([]);
      expect(outs.some((o) => o.to === "pad" && o.line === "ack,1\n")).toBe(false);
    });

  it("주변광 자리가 있어도 시작 때 켜져 있던 큐브는 식별 한 번에 자기 자리를 잡는다", () => {
    const id = createIdentity(createTracker());
    const amb = { xy: sensorXy(1, 9), peak: 300 };
    let dark = { from: 0, to: 0 };
    const outs: Out[] = [];
    let t = 0;
    const feed = (o: Out[]) => {
      for (const x of o) {
        outs.push(x);
        const m = x.to === "pad" ? /^ident,1,(\d+)/.exec(x.line) : null;
        if (m) dark = { from: t + 60, to: t + 60 + Number(m[1]) };
      }
    };
    const lit = () => (t >= dark.from && t < dark.to ? [] : [P1]);
    feed(id.frame(0, withAmbient([P1], amb)));
    for (; t < 300;) feed(id.frame((t += 50), withAmbient(lit(), amb)));
    feed(id.link(1, mac(1), t));
    feed(id.event(1, 1, "placed", t));
    for (const end = t + 3000; t < end;) feed(id.frame((t += 50), withAmbient(lit(), amb)));
    expect(id.seated(1)).toBe(idOf(1));
    expect(outs.filter((o) => o.to === "pad" && o.line.startsWith("ident"))).toHaveLength(1);
  });

  // 붙어 한 빛이 된 두 큐브(합쳐짐, 6.3)
  function mergedPair() {
    const s = new Sim();
    s.link(1);
    s.link(2);
    s.ev(1, "placed");
    s.light(1, [60, 60]);
    s.run(1500);
    s.ev(2, "placed");
    s.light(2, [130, 60]);
    s.run(1500);
    for (let x = 130; x > 85; x -= 15) {
      s.light(2, [x, 60]);
      s.run(50);
    }
    s.light(2, [75, 60]);
    s.run(1000);
    return s;
  }
  const vacated = (s: Sim, n: number, slot: number) => ({
    nulls: s.outs
      .slice(n)
      .filter((x) => x.to === "core" && x.type === "cube" && x.payload.id === idOf(slot) && !x.payload.xy).length,
    unlink: s.outs.slice(n).some((x) => x.to === "pad" && x.line === `unlink,${slot}\n`),
  });

  it("합쳐진 두 큐브가 같이 밀려 나가면(S1 눌린 채 빛 없음) 3 s 뒤 둘 다 unlink · xy: null", () => {
    const s = mergedPair();
    const n = s.outs.length;
    s.light(1, null);
    s.light(2, null);
    s.run(2500);
    expect(vacated(s, n, 1)).toEqual({ nulls: 0, unlink: false });
    expect(vacated(s, n, 2)).toEqual({ nulls: 0, unlink: false });
    s.run(3000);
    expect(vacated(s, n, 1)).toEqual({ nulls: 1, unlink: true });
    expect(vacated(s, n, 2)).toEqual({ nulls: 1, unlink: true });
  });

  it("합쳐진 큐브는 마지막 자리 곁에 빛이 남아 있는 동안(아직 섞여 있을 수 있음) 자리를 비우지 않는다", () => {
    const s = mergedPair();
    const n = s.outs.length;
    s.run(10_000);
    expect(vacated(s, n, 2)).toEqual({ nulls: 0, unlink: false });
    expect(vacated(s, n, 1)).toEqual({ nulls: 0, unlink: false });
  });

  for (const dx of [40, 80])
    it(`합쳐진 두 큐브를 붙인 채 ${dx} mm 밀고 두어도(S1 눌림, 빛 있음) 자리를 비우지 않는다`, () => {
      const s = mergedPair();
      const n = s.outs.length;
      for (let k = 1; k <= 10; k++) {
        s.light(1, [60 + (dx * k) / 10, 60]);
        s.light(2, [75 + (dx * k) / 10, 60]);
        s.run(100);
      }
      s.run(10_000);
      expect(vacated(s, n, 1)).toEqual({ nulls: 0, unlink: false });
      expect(vacated(s, n, 2)).toEqual({ nulls: 0, unlink: false });
    });

  it("책상 큐브의 식별이 끝내 실패하면(쉼) unlink 줄로 인식을 풀어 적외선을 끄고 잠들 수 있게 한다", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed"); // 책상: 빛 없음
    s.run(15_000);
    const unlinks = () => s.pad().filter((l) => l === "unlink,1\n").length;
    expect(unlinks()).toBe(1);
    expect(s.cubes()).toEqual([]);
    // 다시 놓으면 보통처럼 다시 식별해 자리를 잡는다
    s.ev(1, "removed");
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(3000);
    expect(s.id.seated(1)).toBe(idOf(1));
  });

  it("합쳐져 자리를 지키는 큐브는 식별이 쉬어도 unlink하지 않는다(적외선이 꺼지면 붙은 큐브가 사라진다)", () => {
    const s = mergedPair();
    s.run(15_000);
    expect(s.pad().filter((l) => l.startsWith("unlink"))).toEqual([]);
  });

  it("책상으로 쉬던 큐브의 표지 빛(2 s)이 패드에 보이면 그 안에 식별을 보내고 자리를 잡는다", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed"); // 패드 가장자리: 빛 없음
    s.run(15_000); // 식별이 쉬고 인식을 풂
    const idents = () => s.pad().filter((l) => l.startsWith("ident,1,")).length;
    const before = idents();
    // 들지 않고 밀어 넣은 뒤 큐브의 표지 빛(10 s마다 2 s)이 켜짐: placed는 다시 오지 않는다
    s.light(1, P1);
    s.run(2000);
    expect(idents()).toBeGreaterThan(before); // 표지 빛이 꺼지기 전에 식별이 나간다(큐브는 식별을 받으면 5 s 더 켜 둔다)
    s.run(2000);
    expect(s.id.seated(1)).toBe(idOf(1));
  });

  it("앱이 없던 동안 패드가 인식을 풀어 빛이 꺼졌다가, 앱이 돌아와 C,up · placed · 빛이 다시 오면 다시 자리를 잡는다", () => {
    const s = new Sim();
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(3000);
    expect(s.id.seated(1)).toBe(idOf(1));
    // 패드가 큐브 인식을 풂(ping 5 s 없음): 큐브는 S1이 눌린 채 적외선을 끈다
    s.light(1, null);
    s.run(10_000);
    const acks = () => s.pad().filter((l) => l === "ack,1\n").length;
    const before = acks();
    // 앱이 돌아옴: 패드가 H · C,up을 다시 내고, 큐브는 CMD_ASSIGN에 적외선을 켜고 placed를 다시 보낸다
    s.link(1);
    s.ev(1, "placed");
    s.light(1, P1);
    s.run(3000);
    expect(s.id.seated(1)).toBe(idOf(1));
    expect(acks()).toBe(before + 1);
    expect(near(s.cubes().at(-1)!.payload.xy, P1)).toBe(true);
  });
});
