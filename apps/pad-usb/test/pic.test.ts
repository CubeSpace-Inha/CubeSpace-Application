import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crc16, encodePic, rotatePic, type LedPic } from "../../../packages/protocol/src/pic";
import { ledLine, rotateRows } from "../src/glyph";
import type { Deg } from "../src/heading";
import type { Out } from "../src/identity";
import { out, parseLine } from "../src/lines";
import { createPicQueue } from "../src/picQueue";
import { createRunner } from "../src/runner";

// 펌웨어 host_test/test_pic.cpp의 make_pic과 같은 그림(protocol pic.test.ts의 SAMPLE)
const SAMPLE: LedPic = {
  loop: false,
  palette: ["#FF0000", "#102030"],
  frames: [
    { ms: 100, px: [1, ...Array<number>(63).fill(0)] },
    { ms: 300, px: [...Array<number>(63).fill(0), 2] },
  ],
};

const A = "E1:F1";
const B = "E2:F2";
const SLOTS: Record<string, number> = { [A]: 2, [B]: 3 };
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).toUpperCase().padStart(2, "0")).join("");
const begin = (slot: number, scene: number, p: LedPic) => {
  const b = encodePic(p);
  return `pic,${slot},${scene},${b.length},${crc16(b).toString(16).toUpperCase().padStart(4, "0")}\n`;
};
// 그림 하나를 올리는 줄 전부(Y는 64바이트씩)
const upload = (slot: number, scene: number, p: LedPic) => {
  const b = encodePic(p);
  const ys: string[] = [];
  for (let off = 0; off < b.length; off += 64)
    ys.push(`Y${slot}${off.toString(16).toUpperCase().padStart(4, "0")}${hex(b.subarray(off, off + 64))}\n`);
  return [begin(slot, scene, p), ...ys, `pice,${slot},${scene}\n`];
};
const ledOf = (id: string) => `led,${SLOTS[id]},FFFFFF,0,0000000000000000\n`;

function setup() {
  const pad: string[] = [];
  const core: { cubeId: string; scene: number; code: number }[] = [];
  let heading: Deg = 0;
  const q = createPicQueue({
    toPad: (l) => pad.push(l),
    toCore: (r) => core.push(r),
    slotFor: (id) => SLOTS[id],
    heading: () => heading,
    ledLine: (id) => (SLOTS[id] === undefined ? undefined : ledOf(id)),
  });
  return { q, pad, core, turn: (d: Deg) => (heading = d) };
}
const heads = (pad: string[]) => pad.filter((l) => /^(pic|picx),/.test(l));

describe("pad-usb 그림", () => {
  it("parseLine('G,3,6,0') → { k: 'G', slot: 3, scene: 6, code: 0 }", () => {
    expect(parseLine("G,3,6,0")).toEqual({ k: "G", slot: 3, scene: 6, code: 0 });
    expect(parseLine("G,1,255,9\r")).toEqual({ k: "G", slot: 1, scene: 255, code: 9 });
    for (const bad of ["G,7,6,0", "G,3,6", "G,3,x,0", "G,3,256,0", "G,3,6,-1"]) expect(parseLine(bad)).toBeNull();
    expect(out.picData(2, 0x40, new Uint8Array([0xab, 0x01]))).toBe("Y20040AB01\n");
    expect(out.picBegin(1, 0, 41, 0x2b)).toBe("pic,1,0,41,002B\n");
    expect(out.picEnd(1, 6)).toBe("pice,1,6\n");
    expect(out.picClear(1, 255)).toBe("picx,1,255\n");
  });

  it("그림 하나를 pic · Y(64바이트씩) · pice 줄로 보낸다", () => {
    const { q, pad, core } = setup();
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    const bytes = encodePic(SAMPLE);
    expect(pad[0]).toBe(`pic,2,6,78,${crc16(bytes).toString(16).toUpperCase().padStart(4, "0")}\n`);
    const ys = pad.slice(1, -1);
    expect(ys.map((l) => l.slice(0, 6))).toEqual(["Y20000", "Y20040"]);
    expect(ys.map((l) => l.slice(6, -1).length)).toEqual([128, 28]);
    expect(ys.map((l) => l.slice(6, -1)).join("")).toBe(hex(bytes));
    expect(pad.at(-1)).toBe("pice,2,6\n");
    expect(core).toEqual([]);
  });

  it("큐브마다 한 번에 하나: G 0을 받으면 다음 그림을 보내고 core에 code 0", () => {
    const { q, pad, core } = setup();
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    q.pic({ cubeId: A, scene: 9, pic: SAMPLE });
    q.pic({ cubeId: B, scene: 6, pic: SAMPLE }); // 다른 큐브는 기다리지 않는다
    expect(heads(pad)).toEqual([begin(2, 6, SAMPLE), begin(3, 6, SAMPLE)]);
    pad.length = 0;
    q.result(2, 6, 0);
    expect(core).toEqual([{ cubeId: A, scene: 6, code: 0 }]);
    expect(pad).toEqual(upload(2, 9, SAMPLE));
  });

  it("캐릭터 장면 지우기는 picx 줄을 보내고 G를 기다린다", () => {
    const { q, pad, core } = setup();
    q.clear({ cubeId: A, scene: 6 });
    q.pic({ cubeId: A, scene: 9, pic: SAMPLE });
    expect(pad).toEqual(["picx,2,6\n"]);
    expect(core).toEqual([]);
    pad.length = 0;
    q.result(2, 6, 0);
    expect(core).toEqual([{ cubeId: A, scene: 6, code: 0 }]);
    expect(pad).toEqual(upload(2, 9, SAMPLE));
  });

  it("G가 0이 아니면 한 번 다시 보내고, 또 실패하면 그 code로 알린다", () => {
    const { q, pad, core } = setup();
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    q.pic({ cubeId: A, scene: 9, pic: SAMPLE });
    const first = [...pad];
    pad.length = 0;
    q.result(2, 6, 1);
    expect(pad).toEqual(first);
    expect(core).toEqual([]);
    pad.length = 0;
    q.result(2, 6, 3);
    expect(core).toEqual([{ cubeId: A, scene: 6, code: 3 }]);
    expect(pad).toEqual(upload(2, 9, SAMPLE));
  });

  it("장면 0을 끝내 못 올리면 장면 0 기억을 지우고 마지막 led 줄로 돌아간다", () => {
    const { q, pad, core } = setup();
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    expect(q.hasLive(A)).toBe(true);
    q.result(2, 0, 2);
    pad.length = 0;
    q.result(2, 0, 2);
    expect(core).toEqual([{ cubeId: A, scene: 0, code: 2 }]);
    expect(pad).toEqual([ledOf(A)]);
    expect(q.hasLive(A)).toBe(false);
  });

  it("30초 안에 G가 없으면 timeout(100)으로 한 번 다시, 또 넘으면 100으로 알린다", () => {
    const { q, pad, core } = setup();
    q.pic({ cubeId: A, scene: 9, pic: SAMPLE });
    q.result(2, 9, 0); // 이 패드는 G를 준다
    core.length = 0;
    pad.length = 0;
    q.tick(1000);
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    q.pic({ cubeId: A, scene: 30, pic: SAMPLE });
    const first = [...pad];
    pad.length = 0;
    q.tick(30_999);
    expect(pad).toEqual([]);
    q.tick(31_000);
    expect(pad).toEqual(first);
    expect(core).toEqual([]);
    pad.length = 0;
    q.tick(60_999);
    expect(pad).toEqual([]);
    q.tick(61_000);
    expect(core).toEqual([{ cubeId: A, scene: 6, code: 100 }]);
    expect(pad).toEqual(upload(2, 30, SAMPLE));
  });

  it("G를 한 번도 못 받은 패드에서 첫 그림이 두 번 시간 초과면 기다리던 것을 모두 unsupported(101)로 알리고 더 보내지 않는다, padRestarted 뒤에는 다시 보낸다", () => {
    const { q, pad, core } = setup();
    q.tick(0);
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    q.pic({ cubeId: A, scene: 9, pic: SAMPLE });
    q.pic({ cubeId: B, scene: 0, pic: SAMPLE });
    q.tick(30_000);
    expect(core).toEqual([]);
    pad.length = 0;
    q.tick(60_000);
    expect(core).toEqual([
      { cubeId: A, scene: 6, code: 101 },
      { cubeId: A, scene: 9, code: 101 },
      { cubeId: B, scene: 0, code: 101 },
    ]);
    // 장면 0을 못 올린 큐브는 led로 돌아가 LED가 계속 돈다
    expect(pad).toEqual([ledOf(B)]);
    expect(q.hasLive(B)).toBe(false);
    core.length = 0;
    pad.length = 0;
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    q.clear({ cubeId: A, scene: 255 });
    q.tick(200_000);
    expect(core).toEqual([
      { cubeId: A, scene: 6, code: 101 },
      { cubeId: A, scene: 255, code: 101 },
    ]);
    expect(pad).toEqual([]);
    core.length = 0;
    q.padRestarted();
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    expect(pad).toEqual(upload(2, 6, SAMPLE));
    expect(core).toEqual([]);
  });

  it("그림 미지원 패드에서도 picClear(0)은 led 줄을 보내고 code 0", () => {
    const { q, pad, core } = setup();
    q.tick(0);
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    q.pic({ cubeId: B, scene: 6, pic: SAMPLE });
    q.tick(30_000);
    q.clear({ cubeId: A, scene: 0 }); // 다시 보낸 장면 0을 지운다
    q.tick(60_000);
    // 지운 올리기는 101로 알리지 않는다(지우기에 이미 0으로 답했다)
    expect(core).toEqual([
      { cubeId: A, scene: 0, code: 0 },
      { cubeId: B, scene: 6, code: 101 },
    ]);
    core.length = 0;
    pad.length = 0;
    q.clear({ cubeId: A, scene: 0 });
    expect(pad).toEqual([ledOf(A)]);
    expect(core).toEqual([{ cubeId: A, scene: 0, code: 0 }]);
  });

  it("장면 0 지우기를 기다리는 동안 reshow가 와도 옛 그림을 다시 올리지 않는다", () => {
    const { q, pad, core, turn } = setup();
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    q.result(2, 0, 0);
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE }); // 캐릭터 장면을 올리는 중
    core.length = 0;
    pad.length = 0;
    q.clear({ cubeId: A, scene: 0 });
    turn(90);
    q.reshow(A);
    q.result(2, 6, 0);
    q.result(2, 0, 0);
    expect(heads(pad)).toEqual([]);
    expect(pad).toEqual([ledOf(A)]);
    expect(core).toEqual([
      { cubeId: A, scene: 0, code: 0 },
      { cubeId: A, scene: 6, code: 0 },
    ]);
    expect(q.hasLive(A)).toBe(false);
  });

  it("장면 0을 올리는 중에 picClear(0)이 오면 그 G 뒤에도 그림이 남지 않는다", () => {
    const { q, pad, core, turn } = setup();
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE }); // 올리는 중
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    turn(90);
    q.reshow(A); // 줄에 선 장면 0도 지우기와 함께 버린다
    pad.length = 0;
    q.clear({ cubeId: A, scene: 0 });
    expect(pad).toEqual([ledOf(A)]);
    expect(core).toEqual([{ cubeId: A, scene: 0, code: 0 }]);
    expect(q.hasLive(A)).toBe(false);
    pad.length = 0;
    // 큐브가 그 그림을 받아 장면 0이 생겼을 수 있다: led로 다시 지우고, 지운 올리기의 결과는 알리지 않는다
    q.result(2, 0, 0);
    expect(pad).toEqual([ledOf(A), ...upload(2, 6, SAMPLE)]);
    expect(core).toEqual([{ cubeId: A, scene: 0, code: 0 }]);

    // 실패해도 다시 보내지 않는다. 그 사이 새 그림이 오면 led 없이 새 그림을 올린다
    const n = setup();
    const newer: LedPic = { ...SAMPLE, loop: true };
    n.q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    n.q.clear({ cubeId: A, scene: 0 });
    n.q.pic({ cubeId: A, scene: 0, pic: newer });
    n.pad.length = 0;
    n.q.result(2, 0, 1);
    expect(n.pad).toEqual(upload(2, 0, newer));
    expect(n.core).toEqual([{ cubeId: A, scene: 0, code: 0 }]);
  });

  it("스스로 다시 올리던 장면 0은 core의 새 장면 0이 오면 결과를 알리지 않고 다시 보내지도 않는다", () => {
    const { q, pad, core, turn } = setup();
    const newer: LedPic = { ...SAMPLE, loop: true };
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    q.result(2, 0, 0);
    core.length = 0;
    turn(90);
    q.reshow(A); // 방향이 바뀌어 스스로 다시 올리는 중
    q.pic({ cubeId: A, scene: 0, pic: newer }); // core가 새 그림을 보낸다
    pad.length = 0;
    // 스스로 올린 것의 G(실패여도): core의 새 기다림을 끝내지 않고, led로 돌아가지도 않고 새 그림을 올린다
    q.result(2, 0, 3);
    expect(core).toEqual([]);
    expect(pad).toEqual(upload(2, 0, rotatePic(newer, 90)));
    q.result(2, 0, 0);
    expect(core).toEqual([{ cubeId: A, scene: 0, code: 0 }]);
    expect(q.hasLive(A)).toBe(true);
  });

  it("그림 미지원 패드에서 pic(0)은 101을 알리고 장면 0을 기억하지 않아 led 줄이 막히지 않는다", () => {
    const { q, pad, core } = setup();
    q.tick(0);
    q.pic({ cubeId: B, scene: 6, pic: SAMPLE });
    q.tick(30_000);
    q.tick(60_000); // G가 한 번도 없어 미지원으로 본다
    core.length = 0;
    pad.length = 0;
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    expect(core).toEqual([{ cubeId: A, scene: 0, code: 101 }]);
    expect(q.hasLive(A)).toBe(false);
    expect(pad).toEqual([ledOf(A)]);
  });

  it("장면 0은 heading만큼 rotatePic해서 보낸다(캐릭터 장면은 돌리지 않는다)", () => {
    const { q, pad, turn } = setup();
    expect(upload(2, 0, rotatePic(SAMPLE, 90))).not.toEqual(upload(2, 0, SAMPLE));
    turn(90);
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    expect(pad).toEqual(upload(2, 0, rotatePic(SAMPLE, 90)));
    q.result(2, 0, 0);
    pad.length = 0;
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    expect(pad).toEqual(upload(2, 6, SAMPLE));
    q.result(2, 6, 0);
    pad.length = 0;
    // 방향이 바뀌어 다시 올릴 때는 지금 방향으로
    turn(180);
    q.reshow(A);
    expect(pad).toEqual(upload(2, 0, rotatePic(SAMPLE, 180)));
  });

  it("순서: 장면 255 지우기 → 장면 0 → 캐릭터 장면, 줄 선 장면 0은 새 것으로 바꾼다", () => {
    const { q, pad, core } = setup();
    const newer: LedPic = { ...SAMPLE, loop: true };
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE }); // 바로 나간다
    q.pic({ cubeId: A, scene: 9, pic: SAMPLE });
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    q.clear({ cubeId: A, scene: 255 });
    q.pic({ cubeId: A, scene: 0, pic: newer });
    for (const scene of [6, 255, 0, 9]) q.result(2, scene, 0);
    expect(heads(pad)).toEqual([begin(2, 6, SAMPLE), "picx,2,255\n", begin(2, 0, newer), begin(2, 9, SAMPLE)]);
    expect(core.map((r) => r.scene)).toEqual([6, 255, 0, 9]);
  });

  it("장면 255 지우기는 장면 0도 지우므로 기억한 장면 0을 그 뒤에 다시 올린다", () => {
    const { q, pad } = setup();
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    q.result(2, 0, 0);
    pad.length = 0;
    q.clear({ cubeId: A, scene: 255 });
    expect(pad).toEqual(["picx,2,255\n"]);
    pad.length = 0;
    q.result(2, 255, 0);
    expect(pad).toEqual(upload(2, 0, SAMPLE));
  });

  it("슬롯을 모르는(끊긴) 큐브의 요청은 보내지 않고 gone(9)으로 알린다", () => {
    const { q, pad, core } = setup();
    q.pic({ cubeId: "ZZ:99", scene: 6, pic: SAMPLE });
    q.reshow("ZZ:99");
    expect(pad).toEqual([]);
    expect(core).toEqual([{ cubeId: "ZZ:99", scene: 6, code: 9 }]);
  });

  it("cubeDown이면 그 큐브의 줄 · 기다림 · 장면 0 기억을 결과 없이 버린다", () => {
    const { q, pad, core } = setup();
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    pad.length = 0;
    q.cubeDown(A);
    expect(q.hasLive(A)).toBe(false);
    q.result(2, 0, 0);
    q.tick(0);
    q.tick(100_000);
    expect(core).toEqual([]);
    expect(pad).toEqual([]);
    q.pic({ cubeId: A, scene: 9, pic: SAMPLE }); // 남은 기다림이 없어 바로 나간다
    expect(pad).toEqual(upload(2, 9, SAMPLE));
  });

  it("core 연결이 끊기면(coreLost) 줄 · 기다림을 결과 없이 버리고 장면 0 기억을 잊는다: 앞 올리기의 G는 삼킨다", () => {
    const { q, pad, core } = setup();
    const newer: LedPic = { ...SAMPLE, loop: true };
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    q.result(2, 0, 0);
    q.pic({ cubeId: A, scene: 9, pic: SAMPLE }); // 올리는 중
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE }); // 줄에 섬
    q.pic({ cubeId: B, scene: 9, pic: SAMPLE }); // 다른 큐브도 올리는 중
    core.length = 0;
    pad.length = 0;
    q.coreLost();
    expect(q.hasLive(A)).toBe(false);
    expect(pad).toEqual([]);
    expect(core).toEqual([]);
    // 새 core가 같은 장면을 보낸다: 앞 올리기의 G를 기다렸다가 보내고, 그 G는 알리지 않는다
    q.pic({ cubeId: A, scene: 9, pic: newer });
    expect(pad).toEqual([]);
    q.result(2, 9, 0);
    expect(core).toEqual([]);
    expect(pad).toEqual(upload(2, 9, newer));
    q.result(2, 9, 0);
    expect(core).toEqual([{ cubeId: A, scene: 9, code: 0 }]);
    // 버린 장면 6은 보내지 않는다. 버린 올리기는 시간이 넘어도 알리지 않는다
    core.length = 0;
    pad.length = 0;
    q.tick(0);
    q.tick(100_000);
    expect(core).toEqual([]);
    expect(pad).toEqual([]);
  });

  it("멈춘(펌웨어 올리는) 큐브의 실패한 올리기는 바로 다시 올리지 않고 resume 때 한 번 다시 올린다", () => {
    const pad: string[] = [];
    const core: { cubeId: string; scene: number; code: number }[] = [];
    let paused = false;
    const q = createPicQueue({
      toPad: (l) => pad.push(l),
      toCore: (r) => core.push(r),
      slotFor: (id) => SLOTS[id],
      heading: () => 0,
      ledLine: () => undefined,
      paused: () => paused,
    });
    q.tick(0);
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    paused = true;
    pad.length = 0;
    q.result(2, 6, 9);
    expect(pad).toEqual([]);
    q.tick(100_000); // 멈춘 동안은 시간도 재지 않는다
    expect(pad).toEqual([]);
    expect(core).toEqual([]);
    paused = false;
    q.tick(100_000);
    q.resume(A);
    expect(pad).toEqual(upload(2, 6, SAMPLE));
    q.result(2, 6, 9); // 두 번째 실패면 끝
    expect(core).toEqual([{ cubeId: A, scene: 6, code: 9 }]);
  });

  it("멈춘 동안 실패해 다시 올리기를 미룬 것은 core가 끊기면 resume 때 버린다", () => {
    const pad: string[] = [];
    const core: { cubeId: string; scene: number; code: number }[] = [];
    let paused = false;
    const q = createPicQueue({
      toPad: (l) => pad.push(l),
      toCore: (r) => core.push(r),
      slotFor: (id) => SLOTS[id],
      heading: () => 0,
      ledLine: () => undefined,
      paused: () => paused,
    });
    q.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    paused = true;
    q.result(2, 6, 9);
    q.coreLost();
    paused = false;
    pad.length = 0;
    q.resume(A);
    expect(pad).toEqual([]);
    expect(core).toEqual([]);
    q.pic({ cubeId: A, scene: 9, pic: SAMPLE }); // 기다림이 비어 바로 나간다
    expect(pad).toEqual(upload(2, 9, SAMPLE));
  });

  it("한 색 그림의 rotatePic은 rotateRows와 같다(0 · 90 · 180 · 270)", () => {
    const rows = [0x18, 0x3c, 0x7e, 0xff, 0x18, 0x18, 0x18, 0x1f]; // 위아래 · 좌우가 다른 도안
    const cells = (rs: number[]) => rs.flatMap((r) => Array.from({ length: 8 }, (_, x) => (r >> (7 - x)) & 1));
    const pic: LedPic = { loop: false, palette: ["#FFFFFF"], frames: [{ ms: 100, px: cells(rows) }] };
    for (const d of [0, 90, 180, 270] as Deg[])
      expect(rotatePic(pic, d).frames[0]!.px).toEqual(cells(rotateRows(rows, d)));
  });
});

describe("runner와 장면 0", () => {
  const H = "H,1.0,AABBCCDDE1F1,0,0,0,0,0,0,0";
  const C = "C,1,up,aa:bb:cc:dd:e1:f1";
  const frame = (ms: number) => `F,${ms},${Array<number>(77).fill(0).join(",")}`;
  const cmd = { cubeId: A, glyph: "1", color: "#00FF00", blink: false };
  const padLines = (o: Out[]) => o.flatMap((x) => (x.to === "pad" ? [x.line] : []));
  const leds = (o: Out[]) => padLines(o).filter((l) => l.startsWith("led,"));
  const results = (o: Out[]) => o.flatMap((x) => (x.to === "core" && x.type === "picResult" ? [x.payload] : []));
  // 큐브 하나(슬롯 1)에 장면 0 그림이 올라간 상태
  const live = () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    r.line(0, frame(100));
    r.line(0, C);
    r.led(cmd);
    r.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    expect(padLines(outs).at(-1)).toBe("pice,1,0\n");
    r.line(10, "G,1,0,0");
    expect(results(outs)).toEqual([{ cubeId: A, scene: 0, code: 0 }]);
    outs.length = 0;
    return { r, outs };
  };

  it("장면 0 지우기는 picx 대신 마지막 led 줄을 보내고 바로 code 0, 그 뒤 led 줄은 다시 나간다", () => {
    const { r, outs } = live();
    r.picClear({ cubeId: A, scene: 0 });
    expect(padLines(outs)).toEqual([ledLine(1, cmd, 0)]);
    expect(results(outs)).toEqual([{ cubeId: A, scene: 0, code: 0 }]);
    outs.length = 0;
    const next = { ...cmd, glyph: "2" };
    r.led(next);
    expect(padLines(outs)).toEqual([ledLine(1, next, 0)]);
  });

  it("캐릭터 장면을 올리는 중에도 picClear(0)은 바로 led 줄을 보내고 code 0", () => {
    const { r, outs } = live();
    r.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    outs.length = 0;
    r.picClear({ cubeId: A, scene: 0 });
    expect(padLines(outs)).toEqual([ledLine(1, cmd, 0)]);
    expect(results(outs)).toEqual([{ cubeId: A, scene: 0, code: 0 }]);
    outs.length = 0;
    const next = { ...cmd, glyph: "2" };
    r.led(next); // core의 led가 G를 기다리지 않고 바로 나간다
    expect(padLines(outs)).toEqual([ledLine(1, next, 0)]);
  });

  it("장면 0 그림이 있는 동안 runner.led는 led 줄을 내지 않는다", () => {
    const { r, outs } = live();
    r.led({ ...cmd, glyph: "2" });
    expect(padLines(outs)).toEqual([]);
  });

  it("큐브 윗면 밝기는 연결된 큐브에 보내고, 큐브가 다시 붙거나 패드가 다시 켜지면 또 보낸다", () => {
    const { r, outs } = live();
    const cb = () => padLines(outs).filter((l) => l.startsWith("cbright,"));
    r.cubeBright(3);
    expect(cb()).toEqual(["cbright,1,3\n"]);
    outs.length = 0;
    r.line(3000, C);
    expect(cb()).toEqual(["cbright,1,3\n"]);
    outs.length = 0;
    r.line(4000, H);
    expect(cb()).toEqual(["cbright,1,3\n"]);
  });

  it("찾기에 도안이 오면 켬 도안 대신 그 도안(큐브 이름 글자)을 흰색으로 깜빡인다", () => {
    const { r, outs } = live();
    const glyph = ["........", "..####..", ".##..##.", ".##..##.", ".######.", ".##..##.", ".##..##.", "........"];
    r.find(A, glyph);
    expect(leds(outs)).toEqual([ledLine(1, { cubeId: A, glyph, color: "#FFFFFF", blink: true }, 0)]);
  });

  // 방향 바뀜은 위 rotatePic 시험의 turn(180) 뒤 reshow에서 본다
  it("G 0 뒤 찾기가 끝나거나 C up · 패드 재시작 · 방향 바뀜으로 led를 다시 낼 때는 장면 0을 다시 올린다", () => {
    const { r, outs } = live();
    const reup = upload(1, 0, SAMPLE);

    // 찾기 깜빡임도 led 명령이라 큐브가 장면 0을 지운다(cube_fw.ino CMD_LED): 같은 방향이어도 다시 올린다
    r.find(A);
    expect(leds(outs)).toEqual(["led,1,FFFFFF,1,3C4299A5A599423C\n"]);
    outs.length = 0;
    r.line(2200, frame(2300));
    expect(padLines(outs)).toEqual(reup);
    r.line(2210, "G,1,0,0");
    outs.length = 0;

    r.line(2300, C);
    expect(leds(outs)).toEqual([]);
    expect(heads(padLines(outs))).toEqual([reup[0]]);
    outs.length = 0;

    // 올리는 중에 패드가 다시 켜져 G가 오지 않는다: 기다림을 버리고 한 번만 다시 올린다
    r.line(3000, H);
    r.line(3000, C);
    r.line(3010, frame(50)); // millis()가 뒤로 감 = 재시작
    r.line(3020, "G,1,0,0");
    expect(leds(outs)).toEqual([]);
    expect(heads(padLines(outs))).toEqual([reup[0]]);
  });

  it("같은 방향이면 reshow는 다시 올리지 않는다(배터리 B 줄 · H)", () => {
    const { r, outs } = live();
    r.line(20, "B,1,5,4100,88,1"); // 도크 위 배터리 줄은 올 때마다 방향을 0으로 다시 맞춘다
    r.line(30, "B,1,6,4100,88,1");
    r.line(40, H);
    expect(heads(padLines(outs))).toEqual([]);
    expect(leds(outs)).toEqual([]);
  });

  it("C up 뒤에는 같은 방향이어도 다시 올린다", () => {
    const { r, outs } = live();
    r.line(20, C);
    expect(heads(padLines(outs))).toEqual([upload(1, 0, SAMPLE)[0]]);
    r.line(30, "G,1,0,0");
    outs.length = 0;
    r.line(40, "B,1,5,4100,88,1");
    expect(heads(padLines(outs))).toEqual([]);
    // padRestarted는 올린 방향만 잊고 그림은 남긴다
    const { q, pad } = setup();
    q.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    q.result(2, 0, 0);
    pad.length = 0;
    q.padRestarted();
    expect(q.hasLive(A)).toBe(true);
    q.reshow(A);
    expect(pad).toEqual(upload(2, 0, SAMPLE));
  });

  it("포트를 새로 열면(reset) 그림 기다림을 버리고 다시 붙을 때 장면 0을 올린다", () => {
    const { r, outs } = live();
    r.line(20, C); // 다시 올리는 중에 포트가 끊긴다
    r.reset();
    outs.length = 0;
    r.line(0, H);
    r.line(0, frame(100));
    r.line(0, C);
    expect(leds(outs)).toEqual([]);
    expect(heads(padLines(outs))).toEqual([upload(1, 0, SAMPLE)[0]]);
  });

  it("그림 미지원 패드에서 pic(0)이 101로 끝나면 그 뒤 runner.led는 led 줄을 계속 보낸다", () => {
    const outs: Out[] = [];
    const r = createRunner((o) => outs.push(o));
    r.line(0, H);
    r.line(0, frame(100));
    r.line(0, C);
    r.led(cmd);
    r.tick(0);
    r.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    r.tick(30_000);
    r.tick(60_000); // G가 한 번도 없어 미지원으로 본다
    outs.length = 0;
    r.pic({ cubeId: A, scene: 0, pic: SAMPLE });
    expect(results(outs)).toEqual([{ cubeId: A, scene: 0, code: 101 }]);
    expect(padLines(outs)).toEqual([ledLine(1, cmd, 0)]);
    outs.length = 0;
    const next = { ...cmd, glyph: "2" };
    r.led(next);
    expect(padLines(outs)).toEqual([ledLine(1, next, 0)]);
  });

  it("core 연결이 끊기면(coreLost) 장면 0 기억을 잊어 그 뒤 runner.led는 led 줄을 보낸다", () => {
    const { r, outs } = live();
    r.coreLost();
    expect(padLines(outs)).toEqual([]);
    const next = { ...cmd, glyph: "2" };
    r.led(next);
    expect(padLines(outs)).toEqual([ledLine(1, next, 0)]);
  });

  it("C down이면 장면 0 기억을 버려 다시 붙을 때 led 줄을 보낸다", () => {
    const { r, outs } = live();
    r.line(20, "C,1,down");
    r.line(30, C);
    expect(padLines(outs).filter((l) => !l.startsWith("error,"))).toEqual([ledLine(1, cmd, 0)]);
  });
});

describe("runner와 펌웨어 올리기", () => {
  const H = "H,1.0,AABBCCDDE1F1,0,0,0,0,0,0,0";
  const C = "C,1,up,aa:bb:cc:dd:e1:f1";
  const frame = (ms: number) => `F,${ms},${Array<number>(77).fill(0).join(",")}`;
  const padLines = (o: Out[]) => o.flatMap((x) => (x.to === "pad" ? [x.line] : []));
  const coreOf = (o: Out[], type: string) =>
    o.flatMap((x) => (x.to === "core" && x.type === type && "payload" in x ? [x.payload] : []));
  const MARKER = new TextEncoder().encode("CUBESPACE_CUBE_OTA_V1");
  const image = new Uint8Array(300).fill(0);
  image[0] = 0xe9;
  image.set(MARKER, 1);
  const sha256 = createHash("sha256").update(image).digest("hex");
  const rig = () => {
    const outs: Out[] = [];
    const r = createRunner(
      (o) => outs.push(o),
      {},
      () => {},
      () => image,
    );
    r.line(0, H);
    r.line(0, frame(100));
    r.line(0, C);
    outs.length = 0;
    return { r, outs };
  };

  it("V 줄은 칸 0이면 패드, 칸이 붙은 큐브면 그 cubeId로 core에 간다. 모르는 칸은 버린다", () => {
    const { r, outs } = rig();
    r.line(10, "V,0,0123456789abcdef");
    r.line(10, "V,1,fedcba9876543210");
    r.line(10, "V,4,fedcba9876543210");
    expect(coreOf(outs, "version")).toEqual([
      { target: "pad", hash: "0123456789abcdef" },
      { target: "cube", cubeId: A, hash: "fedcba9876543210" },
    ]);
  });

  it("늦게 붙는 core도 해시를 받게 패드 · 큐브 해시를 쥔다. C down이면 그 큐브를, 패드 재시작 · 포트 끊김이면 모두 잊는다", () => {
    const { r } = rig();
    expect(r.versions()).toEqual([]);
    r.line(10, "V,0,0123456789abcdef");
    r.line(10, "V,1,fedcba9876543210");
    r.line(10, "V,4,fedcba9876543210"); // 모르는 칸
    expect(r.versions()).toEqual([
      { target: "pad", hash: "0123456789abcdef" },
      { target: "cube", cubeId: A, hash: "fedcba9876543210" },
    ]);
    r.line(20, "C,1,down");
    expect(r.versions()).toEqual([{ target: "pad", hash: "0123456789abcdef" }]);
    r.line(30, C);
    r.line(30, "V,1,fedcba9876543210");
    r.line(40, H);
    r.line(40, frame(50)); // millis()가 뒤로 감 = 재시작
    expect(r.versions()).toEqual([]);
    r.line(50, "V,0,0123456789abcdef");
    r.line(50, C);
    r.line(50, "V,1,fedcba9876543210");
    expect(r.versions()).toHaveLength(2);
    r.reset();
    expect(r.versions()).toEqual([]);
  });

  it("재시작한 패드가 첫 F 전에 보낸 V는 재시작 처리 뒤에도 남는다", () => {
    const { r } = rig();
    r.line(10, "V,0,1111111111111111");
    r.line(20, H);
    r.line(20, "V,0,0123456789abcdef");
    r.line(20, frame(50));
    expect(r.versions()).toEqual([{ target: "pad", hash: "0123456789abcdef" }]);
  });

  it("core가 끊기면 그림 줄을 먼저 버린 뒤 올리기를 멈춘다: otax 뒤에 미뤄 둔 그림을 보내지 않는다", () => {
    const { r, outs } = rig();
    r.otaStart({ cubeId: A, path: "/a.bin", sha256 });
    r.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    outs.length = 0;
    r.coreLost();
    expect(padLines(outs)).toEqual(["otax,1\n"]);
  });

  it("그림은 그 큐브의 펌웨어 올리기 동안 보내지 않고 둔다. 올리기가 끝나면 보낸다", () => {
    const { r, outs } = rig();
    r.otaStart({ cubeId: A, path: "/a.bin", sha256 });
    expect(padLines(outs).filter((l) => l.startsWith("Q1"))).toHaveLength(1);
    outs.length = 0;
    r.pic({ cubeId: A, scene: 6, pic: SAMPLE });
    expect(padLines(outs)).toEqual([]);
    outs.length = 0;
    r.otaCancel({ cubeId: A });
    expect(coreOf(outs, "otaResult")).toHaveLength(1);
    expect(padLines(outs).some((l) => l.startsWith("pic,1,6"))).toBe(true);
  });
});
