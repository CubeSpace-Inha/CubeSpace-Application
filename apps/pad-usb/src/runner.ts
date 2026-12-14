// 패드 줄 → core 메시지. 포트·pipe를 모르는 순수 부분이라 기록 파일로 시험한다.
// 시계: identity·tracker·heading은 모두 패드 millis()(F·A 줄의 ms)로 돈다. 줄에 ms가 없는 C·E·D·B는
// 받은 시각(recvMs)에 마지막 F의 (패드 ms − recvMs) 차를 더해 패드 시계로 옮긴다.
import type { LedCommand } from "../../../packages/protocol/src/pad";
import { createHeadings, estimateHeading } from "./heading";
import { createIdentity, type Out } from "./identity";
import { ledLine } from "./glyph";
import { cubeId, out, parseLine, type PadLine } from "./lines";
import { createOtaQueue } from "./otaQueue";
import { createPicQueue } from "./picQueue";
import { createTracker, type TrackerOpts } from "./tracker";

const FIND_MS = 2000;
const STILL_FRAMES = 3; // 빛이 이만큼 프레임 동안 2 mm 안 움직이면 멈춘 것
const KEEP_A_MS = 5000;
const KEEP_POINTS = 200;
const A_MARGIN_MS = 150;
const WRAP = 2 ** 32; // 패드 millis()는 uint32라 약 49.7일마다 0으로 돈다
const WRAP_SLACK_MS = 1000; // 넘어간 ms 차가 받은 시각 차와 이만큼 안에서 맞으면 넘어감, 아니면 재시작

type Xy = [number, number];
type Track = { pad: { ms: number; xy: Xy }[]; still: number };
type Acc = { ms: number; ax: number; ay: number };
type Version = { target: "pad"; hash: string } | { target: "cube"; cubeId: string; hash: string };

// onRestart: USB는 그대로인데 패드가 다시 켜졌을 때(F의 ms가 뒤로 감). core가 끊김을 알도록 main이 pipe를 닫았다 연다
export function createRunner(
  send: (o: Out) => void,
  trackerOpts: Partial<TrackerOpts> = {},
  onRestart: () => void = () => {},
  readFile: (path: string) => Uint8Array = () => {
    throw new Error("readFile 없음");
  },
) {
  let identity = createIdentity(createTracker(trackerOpts));
  const headings = createHeadings();
  const slotOf = new Map<number, string>();
  const leds = new Map<string, LedCommand>();
  const errors = new Map<string, boolean>(); // core가 마지막으로 말한 큰 에러 표시(큐브가 쥐고 있어 다시 붙으면 다시 보낸다)
  const finds = new Map<string, number>(); // 큐브 id → 깜빡임 끝낼 패드 ms
  const tracks = new Map<string, Track>();
  const accs = new Map<string, Acc[]>();
  // 첫 F 전의 C·E·D·B는 패드 시계 차를 모르니 쌓아 뒀다가 첫 F 뒤에 순서대로 처리한다
  let pending: { recvMs: number; text: string }[] = [];
  let gotFrame = false;
  let lastFrame: string | null = null;
  let sensorsOn = false; // 설정 > 테스트: 센서 값을 core로 보낸다
  let sensorPeak: number[] | null = null; // 켠 뒤 칸마다 최댓값. core까지 가며 솎이지 않게 모든 프레임을 여기서 모은다
  let lastCubeBright: number | null = null; // 큐브 윗면 밝기 단계. 큐브는 다시 켜면 원래 밝기라 붙을 때마다 보낸다
  let lastBright: number | null = null; // 패드는 켤 때 100으로 돌아가므로 기억해 두고 다시 보낸다
  let info: { padId: string; fw: string } | null = null;
  // 패드 · 큐브 빌드 해시(V 줄). core pipe는 H 뒤에 열려 그 앞의 V를 놓치므로 core가 붙을 때 다시 보낸다
  let padHash: string | null = null;
  const cubeHashes = new Map<string, string>(); // 큐브 id → 해시
  let offset = 0;
  let padMs = 0; // 넘어감을 이어 붙인 패드 시계
  let epoch = 0; // 지금까지 넘어간 만큼(WRAP의 배수)
  let lastRecv = 0; // 마지막 F를 받은 시각

  // A 줄의 패드 ms를 넘어감을 이어 붙인 시계로. F 직전 · 직후에 온 줄도 가장 가까운 쪽으로 붙인다
  const extend = (raw: number) => {
    const ms = raw + epoch;
    return ms > padMs + WRAP / 2 ? ms - WRAP : ms < padMs - WRAP / 2 ? ms + WRAP : ms;
  };

  const slotFor = (id: string) => [...slotOf].find(([, v]) => v === id)?.[0];
  const toPad = (line: string) => send({ to: "pad", line });
  // 펌웨어 올리기는 core 쪽 시계를 쓰지 않고 벽시계로 잰다(tick은 main이 부른다)
  const ota = createOtaQueue({
    toPad,
    toCore: (type, payload) => {
      send({ to: "core", type, payload } as Out);
      // 올리기가 끝나면(결과를 낸 뒤) 멈춰 둔 그림을 보낸다
      if (type === "otaResult") queue.resume((payload as { cubeId: string }).cubeId);
    },
    slotFor: (id) => slotFor(id),
    idForSlot: (slot) => slotOf.get(slot),
    readFile,
  });
  const queue = createPicQueue({
    paused: (id) => ota.busy(id),
    toPad,
    toCore: (payload) => send({ to: "core", type: "picResult", payload }),
    slotFor,
    heading: (id) => headings.get(id),
    // 찾기 깜빡임 중이면 끝날 때 보낸다
    ledLine: (id) => {
      const cmd = leds.get(id);
      const slot = slotFor(id);
      return cmd && slot !== undefined && !finds.has(id) ? ledLine(slot, cmd, headings.get(id)) : undefined;
    },
  });

  function sendLed(id: string, cmd: LedCommand) {
    const slot = slotFor(id);
    if (slot !== undefined) toPad(ledLine(slot, cmd, headings.get(id)));
  }
  // 장면 0이 떠 있으면 led가 그것을 지우므로 대신 장면 0을 다시 올린다
  const sendLastLed = (id: string) => {
    if (queue.hasLive(id)) return queue.reshow(id);
    const cmd = leds.get(id);
    if (cmd) sendLed(id, cmd);
  };
  // 말한 적 없는 큐브는 끔으로 맞춘다(앞 연결에서 켠 표시가 남아 있을 수 있다)
  const sendError = (id: string) => {
    const slot = slotFor(id);
    if (slot !== undefined) toPad(out.error(slot, errors.get(id) ?? false));
  };
  // 방향이 바뀌면 그림을 다시 보낸다. 찾기 깜빡임 중이면 끝날 때 새 방향으로 돌아간다
  const redraw = (id: string) => {
    if (!finds.has(id)) sendLastLed(id);
  };

  function finishTrack(id: string) {
    const t = tracks.get(id)!;
    tracks.delete(id);
    const from = t.pad[0]!.ms - A_MARGIN_MS;
    const to = t.pad[t.pad.length - 1]!.ms + A_MARGIN_MS;
    const d = estimateHeading(
      t.pad,
      (accs.get(id) ?? []).filter((a) => a.ms >= from && a.ms <= to),
    );
    if (d === null || d === headings.get(id)) return;
    headings.pushed(id, d);
    redraw(id);
  }

  function emit(outs: Out[], isFrame: boolean) {
    const touched = new Set<string>();
    for (const o of outs) {
      send(o);
      if (o.to !== "core") continue;
      if (o.type === "cube") {
        const { id, xy } = o.payload;
        if (!xy) {
          tracks.delete(id);
          continue;
        }
        const t = tracks.get(id) ?? { pad: [], still: 0 };
        t.pad.push({ ms: padMs, xy });
        if (t.pad.length > KEEP_POINTS) t.pad.shift();
        t.still = 0;
        tracks.set(id, t);
        touched.add(id);
      } else if (o.type === "diag" && o.payload.docked) {
        headings.docked(o.payload.id);
        redraw(o.payload.id);
      }
    }
    if (!isFrame) return;
    for (const [id, t] of [...tracks]) {
      if (touched.has(id)) continue;
      t.pad.push({ ms: padMs, xy: t.pad[t.pad.length - 1]!.xy });
      if (++t.still >= STILL_FRAMES) finishTrack(id);
    }
  }

  function endFinds() {
    for (const [id, until] of [...finds])
      if (padMs >= until) {
        finds.delete(id);
        sendLastLed(id);
      }
  }

  function updateLink(slot: number, mac: string | null, now: number, deferSync = false) {
    const gone = slotOf.get(slot);
    if (!mac) {
      slotOf.delete(slot);
      if (gone) {
        cubeHashes.delete(gone);
        queue.cubeDown(gone);
        ota.cubeDown(gone);
      }
    } else {
      slotOf.set(slot, cubeId(mac));
    }
    // 올리기는 C up(다시 붙음)과 C down(끊김)을 모두 본다. L로 알게 된 연결도 같은 길로 간다
    ota.tick(Date.now());
    ota.line(mac ? { k: "C", slot, up: true, mac } : { k: "C", slot, up: false });
    const events = identity.link(slot, mac, now);
    emit(deferSync ? events.filter((o) => !(o.to === "core" && o.type === "sync")) : events, false);
    if (mac) {
      const id = cubeId(mac);
      queue.forget(id);
      sendLastLed(id);
      sendError(id);
      if (lastCubeBright !== null) toPad(out.cbright(slot, lastCubeBright));
    }
  }

  function handle(l: Exclude<PadLine, { k: "H" | "#" }>, now: number) {
    switch (l.k) {
      case "F":
        if (sensorsOn) {
          const prev = sensorPeak;
          sensorPeak = prev ? l.mv.map((v, i) => Math.max(v, prev[i]!)) : l.mv;
          send({ to: "core", type: "sensors", payload: { mv: l.mv, peak: sensorPeak } });
        }
        emit(identity.frame(l.ms, l.mv), true);
        emit(identity.tick(l.ms), false);
        endFinds();
        break;
      case "C":
        updateLink(l.slot, l.up ? l.mac : null, now);
        break;
      case "L":
        // 슬롯이 바뀐 큐브도 한 목록으로 알린다. 같은 슬롯은 식별 상태와 표시를 지킨다.
        for (const [slot, id] of slotOf) {
          const mac = l.slots[slot - 1];
          if (!mac || cubeId(mac) !== id) updateLink(slot, null, now, true);
        }
        l.slots.forEach((mac, i) => {
          if (mac && !slotOf.has(i + 1)) updateLink(i + 1, mac, now, true);
        });
        send({ to: "core", type: "sync" });
        break;
      case "E":
        emit(identity.event(l.slot, l.seq, l.ev, now), false);
        break;
      case "D":
        emit(identity.dial(l.slot, l.seq, l.level, now), false);
        break;
      case "B":
        emit(identity.battery(l.slot, l.seq, l.pct, l.state), false);
        break;
      case "K":
        send({ to: "core", type: "padButton", payload: {} });
        break;
      case "P":
        break; // echo 답은 main이 벽시계로 잰다
      case "G":
        queue.result(l.slot, l.scene, l.code);
        break;
      case "V": {
        if (l.slot === 0) {
          padHash = l.hash;
          send({ to: "core", type: "version", payload: { target: "pad", hash: l.hash } });
        } else {
          const id = slotOf.get(l.slot);
          if (id) {
            cubeHashes.set(id, l.hash);
            send({ to: "core", type: "version", payload: { target: "cube", cubeId: id, hash: l.hash } });
          }
        }
        break;
      }
      case "U":
      case "O":
        ota.tick(Date.now());
        ota.line(l);
        break;
      case "A": {
        identity.accel(l.slot, l.seq);
        const id = slotOf.get(l.slot);
        if (!id) break;
        const ms = extend(l.ms);
        const a = (accs.get(id) ?? []).filter((x) => x.ms > ms - KEEP_A_MS);
        a.push({ ms, ax: l.ax, ay: l.ay });
        accs.set(id, a);
        break;
      }
    }
  }

  // 패드 시계(millis)에 매인 상태. led·padFrame·방향 기억은 남긴다
  function clearClockState() {
    identity = createIdentity(createTracker(trackerOpts));
    slotOf.clear();
    finds.clear();
    tracks.clear();
    accs.clear();
    pending = [];
    gotFrame = false;
    offset = 0;
    padMs = 0;
    epoch = 0;
  }

  // 패드가 다시 켜졌거나 포트가 바뀌었다: 해시는 새 V 줄로 다시 안다
  function forgetHashes() {
    padHash = null;
    cubeHashes.clear();
  }

  function resendAll() {
    for (const id of leds.keys()) sendLastLed(id);
    for (const id of slotOf.values()) sendError(id);
    if (lastFrame !== null) toPad(out.frame(lastFrame));
    if (lastBright !== null) toPad(out.bright(lastBright));
    if (lastCubeBright !== null) for (const slot of slotOf.keys()) toPad(out.cbright(slot, lastCubeBright));
  }

  return {
    line(recvMs: number, text: string) {
      const l = parseLine(text);
      if (!l || l.k === "#") return;
      if (l.k === "H") {
        // H는 부팅 때도 hello 답으로도 온다. 재시작인지는 다음 F의 ms가 뒤로 갔는지로 가린다.
        // 그때까지 줄은 쌓아 둔다(재시작이면 낡은 시계로 처리하면 안 됨)
        info = { padId: l.mac, fw: l.fw };
        gotFrame = false;
        resendAll();
        return;
      }
      if (l.k === "F") {
        // millis()가 뒤로 갔으면 패드가 다시 켜진 것: 시계에 매인 상태를 새로 만든다.
        // 다만 uint32가 넘어간 것(받은 시각 간격만큼 이어짐)은 재시작이 아니라 이어 붙인다
        const queued = pending;
        let ms = l.ms + epoch;
        if (ms < padMs && Math.abs(ms + WRAP - padMs - (recvMs - lastRecv)) < WRAP_SLACK_MS) {
          epoch += WRAP;
          ms += WRAP;
        }
        const restarted = ms < padMs;
        if (restarted) {
          clearClockState();
          forgetHashes();
          queue.padRestarted();
          ota.padRestarted();
          ms = l.ms;
        }
        pending = [];
        offset = ms - recvMs;
        padMs = ms;
        lastRecv = recvMs;
        gotFrame = true;
        for (const q of queued) handle(parseLine(q.text) as Exclude<PadLine, { k: "H" | "#" }>, q.recvMs + offset);
        handle({ ...l, ms }, ms);
        if (restarted) {
          // 재시작한 패드에 C · placed를 다시 내게 한다(부팅 H를 놓쳤을 수 있다)
          toPad(out.hello());
          resendAll();
          onRestart();
        }
      } else if (gotFrame) handle(l, recvMs + offset);
      else pending.push({ recvMs, text });
    },
    led(cmd: LedCommand) {
      leds.set(cmd.cubeId, cmd);
      if (!finds.has(cmd.cubeId) && !queue.hasLive(cmd.cubeId)) sendLed(cmd.cubeId, cmd);
    },
    rescan() {
      toPad(out.scan());
      send({ to: "core", type: "sync" });
    },
    pic: queue.pic,
    picClear: queue.clear,
    coreLost() {
      // 그림 줄을 먼저 버린다: 올리기를 멈추며 낸 결과가 미뤄 둔 그림을 otax한 큐브로 보내지 않게
      queue.coreLost();
      ota.coreLost(); // 큐브를 멈추게 하고(otax) 남은 차례를 버린다
    },
    tick(nowMs: number) {
      queue.tick(nowMs);
      ota.tick(nowMs);
    },
    otaStart(cmd: { cubeId: string; path: string; sha256: string }) {
      ota.tick(Date.now());
      ota.start(cmd);
    },
    otaCancel: (cmd: { cubeId: string }) => ota.cancel(cmd.cubeId),
    // 큰 에러 표시: 기억해 두고 연결된 큐브에만 보낸다(모르는 큐브는 다시 붙을 때 보낸다)
    error(id: string, on: boolean) {
      errors.set(id, on);
      sendError(id);
    },
    padFrame(cells: string) {
      lastFrame = cells;
      toPad(out.frame(cells));
    },
    sensors(on: boolean) {
      sensorsOn = on;
      sensorPeak = null;
    },
    cubeBright(step: number) {
      lastCubeBright = step;
      for (const slot of slotOf.keys()) toPad(out.cbright(slot, step));
    },
    bright(pct: number) {
      lastBright = pct;
      toPad(out.bright(pct));
    },
    // 받은 도안(큐브 이름 글자, 없으면 켬 도안) 흰 깜빡임 2 s: 끝나면 마지막 led로 돌아간다(끝은 다음 F 줄에서 본다).
    // 맡은 도안을 쓰면 안 묶인 큐브(빈 도안)는 깜빡여도 아무것도 안 보인다
    find(id: string, glyph?: string[]) {
      if (slotFor(id) === undefined) return;
      // 깜빡임 중에 끊겨도 다음 연결에 기본 얼굴을 복원한다.
      if (!leds.has(id)) leds.set(id, { cubeId: id, glyph: "none", color: "#FFFFFF", blink: false });
      finds.set(id, padMs + FIND_MS);
      sendLed(id, { cubeId: id, glyph: glyph ?? "on", color: "#FFFFFF", blink: true });
      queue.forget(id); // 깜빡임도 led 명령이라 큐브가 장면 0을 지운다: 끝나면 다시 올린다
    },
    resendAll,
    // 포트가 끊겼다: 다시 붙어 H가 올 때까지 패드를 모르는 상태로(led·padFrame·장면 0 기억은 남김).
    // 다음 포트는 다른 패드일 수 있어 그림 기다림도 새로
    reset() {
      clearClockState();
      forgetHashes();
      queue.padRestarted();
      ota.padRestarted();
      info = null;
    },
    info: () => info,
    // 아는 해시를 version 메시지 내용으로(core가 새로 붙을 때 main이 보낸다)
    versions(): Version[] {
      return [
        ...(padHash === null ? [] : [{ target: "pad" as const, hash: padHash }]),
        ...[...cubeHashes].map(([cubeId, hash]) => ({ target: "cube" as const, cubeId, hash })),
      ];
    },
    cubes: () => identity.cubes(),
  };
}

// 기록된 줄(받은 시각 ms + 줄)을 차례로 먹인다. 시험과 --replay가 쓴다
export async function runFrom(lines: AsyncIterable<{ ms: number; line: string }>, send: (o: Out) => void) {
  const runner = createRunner(send);
  for await (const { ms, line } of lines) runner.line(ms, line);
  return runner;
}
