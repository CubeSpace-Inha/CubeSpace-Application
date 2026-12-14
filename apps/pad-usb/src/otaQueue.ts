// core의 otaStart를 펌웨어 줄(Q · O · otae)로 나누어 큐브 하나에 올리고 진행 · 결과를 돌려준다. 시각은 tick으로 받는다.
// 흐름 · 숫자 · 문구는 펌웨어 저장소 tools/cube-ota.command(upload)와 같다. 한 번에 한 큐브씩, 나머지는 줄을 선다.
import { createHash } from "node:crypto";
import { out, type PadLine } from "./lines";

const CHUNK = 128; // O 줄 하나의 바이트
const MAX_PENDING = 4; // 결과가 안 온 O 줄 수
const MAX_AHEAD = 8192; // 조각 끝이 마지막 진행 보고보다 앞설 수 있는 바이트(큐브 큐 크기)
const ACK_MS = 5_000; // 조각마다 O 결과를 기다리는 시간
const BEGIN_MS = ACK_MS + 10_000; // 시작 결과(O 0)와 준비됨(U 1)을 기다리는 시간
const STALL_MS = 15_000; // 진행이 이만큼 없으면 포기
const CONFIRM_MS = 90_000; // otae부터 확정(U 4)을 기다리는 시간

const REASONS: Record<number, string> = {
  1: "큐브 배터리가 모자랍니다. 도크에 올리거나 충전하세요",
  2: "이미지 크기가 맞지 않습니다",
  3: "조각 순서가 어긋났습니다",
  4: "큐브가 10초 동안 조각을 받지 못했습니다",
  5: "큐브 연결이 끊겼습니다",
  6: "큐브 전압이 낮아 중단했습니다",
  7: "받은 이미지의 SHA-256이 맞지 않습니다",
  8: "큐브 펌웨어 표식이 없습니다",
  9: "큐브 플래시 쓰기에 실패했습니다",
  10: "중단되었습니다",
  11: "이전 업데이트의 확정을 기다리는 중입니다. 잠시 뒤 다시 하세요",
};
const reasonText = (code: number) => REASONS[code] ?? `알 수 없는 이유(${code})`;
const GONE = "큐브 연결이 끊겼습니다";

type Result = "confirmed" | "rolledBack" | "failed";
type Job = { cubeId: string; data: Uint8Array; sha256: string };
// 시각이 undefined면 첫 tick 전에 생긴 것: 첫 tick부터 잰다
type Run = Job & {
  slot: number;
  sha4: number;
  phase: "begin" | "data" | "end";
  at: number | undefined; // 시작 · otae를 보낸 시각
  acked: boolean; // begin: 시작 결과, end: 끝 결과
  ready: boolean; // begin: U 1, end: U 3
  relinked: boolean;
  next: number; // 다음에 보낼 조각 위치
  pending: Map<number, number | undefined>; // 위치 → 보낸 시각
  progress: number;
  lastMove: number | undefined;
};

export function createOtaQueue(o: {
  toPad(line: string): void;
  toCore(type: "otaProgress" | "otaResult", payload: unknown): void;
  slotFor(id: string): number | undefined;
  idForSlot(slot: number): string | undefined;
  readFile(path: string): Uint8Array;
}) {
  const queue: Job[] = [];
  let run: Run | null = null;
  let now: number | undefined;

  function report(cubeId: string, result: Result, extra: { reason?: string; confirmedCubeId?: string }) {
    o.toCore("otaResult", { cubeId, result, ...extra });
  }

  // 지금 것을 끝내고 다음을 시작한다. otax: 시작한 뒤의 실패라 큐브를 바로 멈추게 한다(큐브가 U 5로 먼저 끝낸 것 제외)
  function finish(result: Result, extra: { reason?: string; confirmedCubeId?: string }, otax = result !== "confirmed") {
    const r = run!;
    run = null;
    if (otax) o.toPad(out.otaAbort(r.slot));
    report(r.cubeId, result, extra);
    next();
  }
  const fail = (reason: string, otax?: boolean) => finish("failed", { reason }, otax);

  function next() {
    while (!run && queue.length > 0) {
      const job = queue.shift()!;
      const slot = o.slotFor(job.cubeId);
      if (slot === undefined) {
        report(job.cubeId, "failed", { reason: "큐브가 연결되어 있지 않습니다" });
        continue;
      }
      run = {
        ...job,
        slot,
        sha4: createHash("sha256").update(job.data).digest().readUInt32LE(0),
        phase: "begin",
        at: now,
        acked: false,
        ready: false,
        relinked: false,
        next: 0,
        pending: new Map(),
        progress: 0,
        lastMove: undefined,
      };
      o.toPad(out.otaBegin(slot, job.data.length, job.sha256));
    }
  }

  // 결과 안 온 것이 4개 미만이고 창 안이면 조각을 보낸다. 모두 결과가 오면 otae
  function pump(r: Run) {
    const total = r.data.length;
    while (r.next < total && r.pending.size < MAX_PENDING) {
      const len = Math.min(CHUNK, total - r.next);
      if (r.next + len - r.progress > MAX_AHEAD) break;
      o.toPad(out.otaData(r.slot, r.next, r.data.subarray(r.next, r.next + len)));
      r.pending.set(r.next, now);
      r.next += len;
    }
    if (r.next >= total && r.pending.size === 0) {
      r.phase = "end";
      r.at = now;
      r.acked = r.ready = false;
      o.toPad(out.otaEnd(r.slot));
    }
  }

  function startData(r: Run) {
    r.phase = "data";
    r.lastMove = now;
    pump(r);
  }

  function onLine(r: Run, l: PadLine) {
    const total = r.data.length;
    const mine = "slot" in l && l.slot === r.slot;
    if (l.k === "U" && mine && l.stage === 5) return fail(reasonText(l.val), false);
    const settled = r.acked || r.ready; // end: 끝 결과나 U 3을 받았다(큐브가 다시 시작할 수 있다)
    if (l.k === "C" && mine && !l.up && !(r.phase === "end" && settled)) return fail(GONE);

    if (r.phase === "begin") {
      if (l.k === "O" && mine && l.off === 0) {
        if (!l.ok) return fail("패드가 시작 명령을 거절했습니다(칸 연결이나 MTU를 확인하세요)");
        r.acked = true;
      } else if (l.k === "U" && mine && l.stage === 1) r.ready = true;
      if (r.acked && r.ready) startData(r);
    } else if (r.phase === "data") {
      if (l.k === "O" && mine && l.off < total) {
        if (!l.ok) return fail(`패드가 조각(위치 ${l.off})을 거절했습니다`);
        if (r.pending.delete(l.off)) r.lastMove = now;
        pump(r);
      } else if (l.k === "U" && mine && l.stage === 2) {
        r.progress = Math.max(r.progress, l.val);
        r.lastMove = now;
        o.toCore("otaProgress", { cubeId: r.cubeId, got: r.progress, total });
        pump(r);
      }
    } else {
      if (l.k === "O" && mine && l.off === total) {
        if (!l.ok) return fail("패드가 끝 명령을 거절했습니다");
        r.acked = true;
      } else if (l.k === "U" && !mine && l.stage === 4 && l.val === r.sha4 && settled) {
        // 다시 시작한 큐브는 패드의 빈 칸 중 가장 낮은 칸을 받는다: 다른 칸에서 온 확정도 이 이미지면 받는다
        return confirmed(l.slot);
      } else if (l.k === "C" && l.up && settled) r.relinked = true;
      else if (l.k === "U" && mine && l.stage === 3) r.ready = true;
      else if (l.k === "U" && mine && l.stage === 4) {
        if (l.val === r.sha4) return confirmed(l.slot);
        const h = (n: number) => n.toString(16).toUpperCase().padStart(8, "0");
        return fail(`확정된 이미지가 다릅니다(받은 ${h(l.val)}, 기대 ${h(r.sha4)})`);
      }
      // END가 받아들여졌다(끝 결과나 U 3 중 먼저 온 것): 다 보냈다고 한 번 알려 core가 확정 기다림으로 바꾸게 한다
      if (!settled && (r.acked || r.ready)) o.toCore("otaProgress", { cubeId: r.cubeId, got: total, total });
    }
  }

  function confirmed(slot: number) {
    const id = o.idForSlot(slot);
    finish("confirmed", id === undefined ? {} : { confirmedCubeId: id });
  }

  function onTick(r: Run, t: number) {
    if (r.phase === "begin") {
      if (t - r.at! >= BEGIN_MS) fail("패드나 큐브가 시작에 답하지 않습니다");
    } else if (r.phase === "data") {
      if ([...r.pending.values()].some((s) => t - s! > ACK_MS)) fail("패드가 조각 결과를 보내지 않았습니다");
      else if (t - r.lastMove! > STALL_MS) fail("진행이 멈췄습니다");
    } else if (t - r.at! >= CONFIRM_MS) {
      if (r.relinked)
        finish("rolledBack", {
          reason: "큐브가 다시 붙었지만 확정이 오지 않았습니다 → 이전 펌웨어로 돌아간 것으로 보입니다",
        });
      else if (r.acked || r.ready)
        finish("rolledBack", {
          reason:
            "확정이 오지 않았습니다. 새 펌웨어가 60 s 안에 패드와 다시 붙지 못해 큐브가 이전 펌웨어로 돌아간 것으로 보입니다",
        });
      else fail("확정 보고를 기다리다 시간이 지났습니다(90초)");
    }
  }

  // 지금 것과 줄 선 것을 모두 실패로 알린다
  function dropAll(reason: string, otax: boolean) {
    const waiting = queue.splice(0);
    if (run) {
      const r = run;
      run = null;
      if (otax) o.toPad(out.otaAbort(r.slot));
      report(r.cubeId, "failed", { reason });
    }
    for (const j of waiting) report(j.cubeId, "failed", { reason });
  }

  const busy = (id: string) => run?.cubeId === id || queue.some((j) => j.cubeId === id);

  return {
    start(cmd: { cubeId: string; path: string; sha256: string }) {
      let data: Uint8Array;
      try {
        data = o.readFile(cmd.path);
      } catch {
        return report(cmd.cubeId, "failed", { reason: "펌웨어 파일을 읽을 수 없습니다" });
      }
      if (createHash("sha256").update(data).digest("hex") !== cmd.sha256.toLowerCase())
        return report(cmd.cubeId, "failed", { reason: "빌드가 바뀌었습니다" });
      if (busy(cmd.cubeId)) return report(cmd.cubeId, "failed", { reason: "이미 올리는 중입니다" });
      queue.push({ cubeId: cmd.cubeId, data, sha256: cmd.sha256.toLowerCase() });
      next();
    },
    cancel(cubeId: string) {
      const reason = reasonText(10);
      if (run?.cubeId === cubeId) return fail(reason);
      const i = queue.findIndex((j) => j.cubeId === cubeId);
      if (i >= 0) {
        queue.splice(i, 1);
        report(cubeId, "failed", { reason });
      }
    },
    line(l: PadLine) {
      if (run && (l.k === "U" || l.k === "O" || l.k === "C")) onLine(run, l);
    },
    tick(nowMs: number) {
      now = nowMs;
      const r = run;
      if (!r) return;
      // 첫 tick 전에 보낸 것은 지금부터 잰다
      r.at ??= nowMs;
      r.lastMove ??= nowMs;
      for (const [off, s] of r.pending) if (s === undefined) r.pending.set(off, nowMs);
      onTick(r, nowMs);
    },
    // 끝 결과 · U 3 뒤에는 큐브가 다시 시작하며 끊기는 것이 정상이다
    cubeDown(id: string) {
      const r = run;
      if (r?.cubeId === id && !(r.phase === "end" && (r.acked || r.ready))) fail(GONE);
    },
    // core가 끊겼다: 큐브는 멈추게 하고 남은 차례도 버린다(알림은 다시 붙는 core가 받지 않아도 된다)
    coreLost() {
      dropAll("PC 서비스 연결이 끊겼습니다", true);
    },
    // 패드가 다시 켜져 큐브 연결이 모두 끊겼다: 새 패드에는 아무것도 보내지 않는다
    padRestarted() {
      dropAll("패드가 다시 시작했습니다", false);
      now = undefined;
    },
    busy,
  };
}
