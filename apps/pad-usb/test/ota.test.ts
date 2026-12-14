import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PadLine } from "../src/lines";
import { createOtaQueue } from "../src/otaQueue";

const A = "E1:F1";
const B = "E2:F2";
const NEW = "E9:F9"; // 확정 뒤 다른 칸으로 다시 붙은 큐브(id를 알 때)
const MARKER = new TextEncoder().encode("CUBESPACE_CUBE_OTA_V1");

// 첫 바이트 0xE9 + 표식 + 채움. 크기는 조각(128) 수를 정한다
function image(len: number, fill = 0) {
  const b = new Uint8Array(len).fill(fill);
  b[0] = 0xe9;
  b.set(MARKER, 1);
  return b;
}
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest();
const shaHex = (b: Uint8Array) => sha(b).toString("hex");
const sha4 = (b: Uint8Array) => sha(b).readUInt32LE(0);

type CoreMsg = { type: "otaProgress" | "otaResult"; payload: unknown };

function setup(files: Record<string, Uint8Array> = { "/a.bin": image(300) }) {
  const pad: string[] = [];
  const core: CoreMsg[] = [];
  const slots: Record<string, number> = { [A]: 2, [B]: 3 };
  const ids: Record<number, string> = { 2: A, 3: B };
  const q = createOtaQueue({
    toPad: (l) => pad.push(l),
    toCore: (type, payload) => core.push({ type, payload }),
    slotFor: (id) => slots[id],
    idForSlot: (slot) => ids[slot],
    readFile: (p) => {
      const f = files[p];
      if (!f) throw new Error("ENOENT");
      return f;
    },
  });
  const L = (l: PadLine) => q.line(l);
  const O = (slot: number, off: number, ok = true) => L({ k: "O", slot, off, ok });
  const U = (slot: number, stage: number, val = 0) => L({ k: "U", slot, stage, val });
  return { q, pad, core, slots, ids, files, L, O, U };
}
type Rig = ReturnType<typeof setup>;

const results = (core: CoreMsg[]) => core.filter((m) => m.type === "otaResult").map((m) => m.payload);
const chunks = (pad: string[], slot: number) => pad.filter((l) => l.startsWith(`O${slot}`));
const offOf = (line: string) => parseInt(line.slice(2, 10), 16);

function start(r: Rig, id = A, path = "/a.bin") {
  r.q.start({ cubeId: id, path, sha256: shaHex(r.files[path]!) });
}
// BEGIN 결과 · 준비됨
function begin(r: Rig, slot = 2) {
  r.O(slot, 0);
  r.U(slot, 1);
}
// 결과가 안 온 조각마다 O 결과를 준다(결과가 새 조각을 부르니 더 없을 때까지). 진행은 주지 않는다
function ackAll(r: Rig, slot = 2) {
  const acked = new Set<number>();
  for (let more = true; more;) {
    more = false;
    for (const o of chunks(r.pad, slot).map(offOf))
      if (!acked.has(o)) {
        acked.add(o);
        r.O(slot, o);
        more = true;
      }
  }
}
// 보낸 조각을 모두 받았다고 알리며 진행도 올린다(otae가 나갈 때까지)
function sendAll(r: Rig, slot = 2, total = 300) {
  const done = new Set<number>();
  for (let guard = 0; guard < 10_000 && !r.pad.includes(`otae,${slot}\n`); guard++) {
    const next = chunks(r.pad, slot)
      .map(offOf)
      .find((o) => !done.has(o));
    if (next === undefined) throw new Error("보낼 조각이 없는데 otae도 없다");
    done.add(next);
    r.O(slot, next);
    r.U(slot, 2, Math.min(total, next + 128));
  }
}

describe("pad-usb 펌웨어 올리기", () => {
  it("성공: Q · O 조각(128바이트) · otae를 보내고 U 4 sha4가 맞으면 confirmed", () => {
    const r = setup();
    r.q.tick(0);
    start(r);
    const data = r.files["/a.bin"]!;
    expect(r.pad).toEqual([`Q2${(300).toString(16).toUpperCase().padStart(8, "0")}${shaHex(data)}\n`]);
    expect(r.q.busy(A)).toBe(true);
    begin(r);
    expect(chunks(r.pad, 2).map(offOf)).toEqual([0, 128, 256]);
    expect(chunks(r.pad, 2)[2]!.length).toBe(1 + 1 + 8 + 44 * 2 + 1);
    sendAll(r);
    expect(r.pad.at(-1)).toBe("otae,2\n");
    r.O(2, 300);
    r.U(2, 3);
    r.U(2, 4, sha4(data));
    expect(results(r.core)).toEqual([{ cubeId: A, result: "confirmed", confirmedCubeId: A }]);
    expect(r.pad).not.toContain("otax,2\n");
    expect(r.q.busy(A)).toBe(false);
  });

  it("같은 칸 확정 sha4가 다르면 failed + otax", () => {
    const r = setup();
    start(r);
    begin(r);
    sendAll(r);
    r.O(2, 300);
    r.U(2, 4, sha4(r.files["/a.bin"]!) ^ 1);
    expect(results(r.core)).toEqual([
      { cubeId: A, result: "failed", reason: expect.stringContaining("확정된 이미지가 다릅니다") },
    ]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
  });

  it("begin refused batt: U 5,1이면 이유 문구로 failed, otax 없음", () => {
    const r = setup();
    start(r);
    r.U(2, 5, 1);
    expect(results(r.core)).toEqual([
      { cubeId: A, result: "failed", reason: "큐브 배터리가 모자랍니다. 도크에 올리거나 충전하세요" },
    ]);
    expect(r.pad).not.toContain("otax,2\n");
  });

  it("BUSY(11) 문구와 모르는 이유 번호", () => {
    const r = setup();
    start(r);
    r.U(2, 5, 11);
    start(r);
    r.U(2, 5, 42);
    expect(results(r.core).map((p) => (p as { reason: string }).reason)).toEqual([
      "이전 업데이트의 확정을 기다리는 중입니다. 잠시 뒤 다시 하세요",
      "알 수 없는 이유(42)",
    ]);
  });

  it("패드가 BEGIN을 거절(O,…,0,0)하면 failed + otax", () => {
    const r = setup();
    start(r);
    r.O(2, 0, false);
    expect(results(r.core)).toEqual([
      { cubeId: A, result: "failed", reason: expect.stringContaining("시작 명령을 거절") },
    ]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
  });

  it("BEGIN에 15 s 동안 답이 없으면 failed + otax", () => {
    const r = setup();
    r.q.tick(0);
    start(r);
    r.O(2, 0);
    r.q.tick(14_999);
    expect(results(r.core)).toEqual([]);
    r.q.tick(15_000);
    expect(results(r.core)).toEqual([
      { cubeId: A, result: "failed", reason: expect.stringContaining("시작에 답하지") },
    ]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
  });

  it("chunk rejected → failed + otax", () => {
    const r = setup();
    start(r);
    begin(r);
    r.O(2, 128, false);
    expect(results(r.core)).toEqual([{ cubeId: A, result: "failed", reason: "패드가 조각(위치 128)을 거절했습니다" }]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
  });

  it("보내지 않은 위치의 O,…,0도 실패다. 위치가 크기 이상인 O(ABORT 답 4294967295)는 무시", () => {
    const r = setup();
    start(r);
    begin(r);
    r.O(2, 4294967295, true);
    r.O(2, 4294967295, false);
    expect(results(r.core)).toEqual([]);
    r.O(2, 300, false); // 크기와 같은 위치(END 답 자리)도 조각 단계에서는 무시
    expect(results(r.core)).toEqual([]);
    r.O(2, 200, false); // 보낸 적 없는 위치(크기 안)
    expect(results(r.core)).toEqual([{ cubeId: A, result: "failed", reason: "패드가 조각(위치 200)을 거절했습니다" }]);
  });

  it("다른 칸의 줄은 무시한다", () => {
    const r = setup();
    start(r);
    r.O(3, 0, false);
    r.U(3, 5, 1);
    r.L({ k: "C", slot: 3, up: false });
    expect(results(r.core)).toEqual([]);
    begin(r);
    expect(chunks(r.pad, 2).length).toBe(3);
  });

  it("ack timeout 5 s → failed + otax", () => {
    const r = setup();
    r.q.tick(0);
    start(r);
    begin(r);
    r.q.tick(1000);
    r.O(2, 0);
    r.O(2, 128);
    r.U(2, 2, 256); // 진행은 계속 있어도 결과가 안 온 조각이 5 s를 넘으면 실패
    r.q.tick(5000);
    expect(results(r.core)).toEqual([]);
    r.q.tick(5001);
    expect(results(r.core)).toEqual([{ cubeId: A, result: "failed", reason: "패드가 조각 결과를 보내지 않았습니다" }]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
  });

  it("진행이 15 s 없으면 failed + otax", () => {
    const r = setup({ "/a.bin": image(20_000) });
    r.q.tick(0);
    start(r);
    begin(r);
    ackAll(r); // 조각 결과는 모두 왔지만 진행(U 2)이 없어 창이 막혔다
    r.q.tick(15_000);
    expect(results(r.core)).toEqual([]);
    r.q.tick(15_001);
    expect(results(r.core)).toEqual([{ cubeId: A, result: "failed", reason: "진행이 멈췄습니다" }]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
  });

  it("window never exceeds 8192 / 4 in flight", () => {
    const r = setup({ "/a.bin": image(30_000) });
    start(r);
    begin(r);
    expect(chunks(r.pad, 2).map(offOf)).toEqual([0, 128, 256, 384]); // 결과 안 온 것 4개
    r.U(2, 2, 512); // 진행만으로는 더 보내지 않는다
    expect(chunks(r.pad, 2)).toHaveLength(4);
    r.O(2, 0);
    expect(chunks(r.pad, 2)).toHaveLength(5);
    // 결과만 주고 진행은 512에 둔다: 조각 끝 − 512 ≤ 8192에서 멈춘다
    ackAll(r);
    expect(Math.max(...chunks(r.pad, 2).map(offOf)) + 128).toBe(512 + 8192);
    r.U(2, 2, 4096);
    ackAll(r);
    expect(Math.max(...chunks(r.pad, 2).map(offOf)) + 128).toBe(4096 + 8192);
  });

  it("confirm on other slot: END 결과 뒤 다른 칸의 U 4가 sha4와 맞으면 confirmed(confirmedCubeId)", () => {
    const r = setup();
    start(r);
    begin(r);
    sendAll(r);
    r.O(2, 300);
    r.ids[4] = NEW;
    r.L({ k: "C", slot: 4, up: true, mac: "aa:bb:cc:dd:e9:f9" });
    r.U(4, 4, sha4(r.files["/a.bin"]!));
    expect(results(r.core)).toEqual([{ cubeId: A, result: "confirmed", confirmedCubeId: NEW }]);
    expect(r.pad).not.toContain("otax,2\n");
  });

  it("END 결과 전의 다른 칸 확정은 받지 않는다", () => {
    const r = setup();
    start(r);
    begin(r);
    sendAll(r);
    r.U(4, 4, sha4(r.files["/a.bin"]!));
    expect(results(r.core)).toEqual([]);
  });

  it("other slot wrong sha ignored → 90 s 뒤 rolledBack", () => {
    const r = setup();
    r.q.tick(0);
    start(r);
    begin(r);
    r.q.tick(1000);
    sendAll(r);
    r.O(2, 300);
    r.U(2, 3);
    r.U(4, 4, sha4(r.files["/a.bin"]!) ^ 1);
    expect(results(r.core)).toEqual([]);
    r.q.tick(1000 + 89_999);
    expect(results(r.core)).toEqual([]);
    r.q.tick(1000 + 90_000);
    expect(results(r.core)).toEqual([
      { cubeId: A, result: "rolledBack", reason: expect.stringContaining("이전 펌웨어로 돌아간") },
    ]);
    expect((results(r.core)[0] as { reason: string }).reason).toContain("60 s");
  });

  it("rolled back after END: END 결과 뒤 90 s 확정 없음, 그 사이 C down은 실패가 아니다", () => {
    const r = setup();
    r.q.tick(0);
    start(r);
    begin(r);
    sendAll(r);
    r.O(2, 300);
    r.L({ k: "C", slot: 2, up: false });
    r.q.cubeDown(A);
    expect(results(r.core)).toEqual([]);
    r.q.tick(90_000);
    expect(results(r.core)).toEqual([
      { cubeId: A, result: "rolledBack", reason: expect.stringContaining("이전 펌웨어로 돌아간") },
    ]);
  });

  it("relinked without confirm: 다시 붙었는데 확정이 없으면 rolledBack(다시 붙음 문구)", () => {
    const r = setup();
    r.q.tick(0);
    start(r);
    begin(r);
    sendAll(r);
    r.O(2, 300);
    r.U(2, 3);
    r.L({ k: "C", slot: 2, up: true, mac: "aa:bb:cc:dd:e1:f1" });
    r.q.tick(90_000);
    expect(results(r.core)).toEqual([
      {
        cubeId: A,
        result: "rolledBack",
        reason: "큐브가 다시 붙었지만 확정이 오지 않았습니다 → 이전 펌웨어로 돌아간 것으로 보입니다",
      },
    ]);
  });

  it("END 결과 전에 90 s가 지나면 failed(되돌아감 아님)", () => {
    const r = setup();
    r.q.tick(0);
    start(r);
    begin(r);
    sendAll(r);
    r.q.tick(90_000);
    expect(results(r.core)).toEqual([
      { cubeId: A, result: "failed", reason: "확정 보고를 기다리다 시간이 지났습니다(90초)" },
    ]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
  });

  it("cubeDown before END → failed + otax", () => {
    const r = setup();
    start(r);
    begin(r);
    r.q.cubeDown(B); // 다른 큐브는 상관없다
    expect(results(r.core)).toEqual([]);
    r.q.cubeDown(A);
    expect(results(r.core)).toEqual([{ cubeId: A, result: "failed", reason: "큐브 연결이 끊겼습니다" }]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
    expect(r.q.busy(A)).toBe(false);
  });

  it("C down 줄도 END 전이면 failed + otax", () => {
    const r = setup();
    start(r);
    r.L({ k: "C", slot: 2, up: false });
    expect(results(r.core)).toEqual([{ cubeId: A, result: "failed", reason: "큐브 연결이 끊겼습니다" }]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
  });

  it("coreLost / padRestarted → failed(대기열 포함)", () => {
    const r = setup({ "/a.bin": image(300), "/b.bin": image(300, 1) });
    start(r);
    start(r, B, "/b.bin");
    begin(r);
    r.q.coreLost();
    expect(results(r.core)).toEqual([
      { cubeId: A, result: "failed", reason: expect.any(String) },
      { cubeId: B, result: "failed", reason: expect.any(String) },
    ]);
    expect(r.pad.at(-1)).toBe("otax,2\n");
    expect(r.q.busy(A) || r.q.busy(B)).toBe(false);

    const r2 = setup();
    start(r2);
    begin(r2);
    const sent = r2.pad.length;
    r2.q.padRestarted();
    expect(results(r2.core)).toEqual([{ cubeId: A, result: "failed", reason: expect.any(String) }]);
    expect(r2.pad.length).toBe(sent); // 새로 켜진 패드에는 보내지 않는다
    expect(r2.q.busy(A)).toBe(false);
  });

  it("progress forwarded every U 2", () => {
    const r = setup();
    start(r);
    begin(r);
    r.U(2, 2, 128);
    r.U(2, 2, 256);
    r.U(2, 2, 128); // 뒤로 가지 않는다
    expect(r.core.filter((m) => m.type === "otaProgress").map((m) => m.payload)).toEqual([
      { cubeId: A, got: 128, total: 300 },
      { cubeId: A, got: 256, total: 300 },
      { cubeId: A, got: 256, total: 300 },
    ]);
  });

  it("END가 받아들여지면(O 결과 또는 U 3) got = total 진행을 한 번 보내 core가 확정 기다림으로 바꾼다", () => {
    const progress = (r: Rig) => r.core.filter((m) => m.type === "otaProgress").map((m) => m.payload);
    const r = setup();
    start(r);
    begin(r);
    sendAll(r);
    r.core.length = 0;
    r.O(2, 300);
    expect(progress(r)).toEqual([{ cubeId: A, got: 300, total: 300 }]);
    r.U(2, 3);
    expect(progress(r)).toHaveLength(1);
    r.U(2, 4, sha4(r.files["/a.bin"]!));
    expect(results(r.core)).toEqual([{ cubeId: A, result: "confirmed", confirmedCubeId: A }]);

    const r2 = setup();
    start(r2);
    begin(r2);
    sendAll(r2);
    r2.core.length = 0;
    r2.U(2, 3); // U 3이 먼저 와도
    r2.O(2, 300);
    expect(progress(r2)).toEqual([{ cubeId: A, got: 300, total: 300 }]);

    const r3 = setup();
    start(r3);
    begin(r3);
    sendAll(r3);
    r3.core.length = 0;
    r3.O(2, 300, false); // 거절이면 보내지 않는다
    expect(progress(r3)).toEqual([]);
  });

  it("빌드가 바뀌면(sha256 다름) 바로 failed, 패드에 아무것도 보내지 않는다", () => {
    const r = setup();
    r.q.start({ cubeId: A, path: "/a.bin", sha256: "00".repeat(32) });
    expect(results(r.core)).toEqual([{ cubeId: A, result: "failed", reason: "빌드가 바뀌었습니다" }]);
    expect(r.pad).toEqual([]);
    r.q.start({ cubeId: A, path: "/없음.bin", sha256: "00".repeat(32) });
    expect(results(r.core)[1]).toEqual({ cubeId: A, result: "failed", reason: expect.any(String) });
    expect(r.pad).toEqual([]);
  });

  it("칸이 없는 큐브는 BEGIN 없이 failed", () => {
    const r = setup();
    delete r.slots[A];
    start(r);
    expect(results(r.core)).toEqual([{ cubeId: A, result: "failed", reason: "큐브가 연결되어 있지 않습니다" }]);
    expect(r.pad).toEqual([]);
  });

  it("한 번에 하나: 다음 start는 대기열, 앞 것이 끝나면 시작", () => {
    const r = setup({ "/a.bin": image(300), "/b.bin": image(300, 1) });
    start(r);
    start(r, B, "/b.bin");
    expect(r.pad.filter((l) => l.startsWith("Q"))).toHaveLength(1);
    expect(r.q.busy(B)).toBe(true);
    r.U(2, 5, 7);
    expect(r.pad.at(-1)!.startsWith(`Q3`)).toBe(true);
  });

  it("cancel: 올리는 중이면 중단 문구 + otax, 대기 중이면 빼고 failed", () => {
    const r = setup({ "/a.bin": image(300), "/b.bin": image(300, 1) });
    start(r);
    start(r, B, "/b.bin");
    r.q.cancel(B);
    expect(results(r.core)).toEqual([{ cubeId: B, result: "failed", reason: "중단되었습니다" }]);
    begin(r);
    r.q.cancel(A);
    expect(results(r.core)[1]).toEqual({ cubeId: A, result: "failed", reason: "중단되었습니다" });
    expect(r.pad.at(-1)).toBe("otax,2\n");
    expect(r.q.busy(A) || r.q.busy(B)).toBe(false);
  });
});
