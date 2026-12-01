// 패드 줄 → core 메시지. 포트·pipe를 모르는 순수 부분이라 기록 파일로 시험한다(명세 7.5).
// 시계: identity·tracker·heading은 모두 패드 millis()(F·A 줄의 ms)로 돈다. 줄에 ms가 없는 C·E·B는
// 받은 시각(recvMs)에 마지막 F의 (패드 ms − recvMs) 차를 더해 패드 시계로 옮긴다.
import type { LedCommand } from "../../../packages/protocol/src/pad";
import { createHeadings, estimateHeading } from "./heading";
import { createIdentity, type Out } from "./identity";
import { ledLine } from "./glyph";
import { cubeId, out, parseLine } from "./lines";
import { createTracker, type TrackerOpts } from "./tracker";

const FIND_MS = 2000;
const STILL_FRAMES = 3; // 빛이 이만큼 프레임 동안 2 mm 안 움직이면 멈춘 것
const KEEP_A_MS = 5000;
const KEEP_POINTS = 200;
const A_MARGIN_MS = 150;

type Xy = [number, number];
type Track = { pad: { ms: number; xy: Xy }[]; still: number };
type Acc = { ms: number; ax: number; ay: number };

export function createRunner(send: (o: Out) => void, trackerOpts: Partial<TrackerOpts> = {}) {
  const identity = createIdentity(createTracker(trackerOpts));
  const headings = createHeadings();
  const slotOf = new Map<number, string>();
  const leds = new Map<string, LedCommand>();
  const finds = new Map<string, number>(); // 큐브 id → 깜빡임 끝낼 패드 ms
  const tracks = new Map<string, Track>();
  const accs = new Map<string, Acc[]>();
  let lastFrame: string | null = null;
  let info: { padId: string; fw: string } | null = null;
  let offset = 0;
  let padMs = 0;

  const slotFor = (id: string) => [...slotOf].find(([, v]) => v === id)?.[0];
  const toPad = (line: string) => send({ to: "pad", line });

  function sendLed(id: string, cmd: LedCommand) {
    const slot = slotFor(id);
    if (slot !== undefined) toPad(ledLine(slot, cmd, headings.get(id)));
  }
  const sendLastLed = (id: string) => {
    const cmd = leds.get(id);
    if (cmd) sendLed(id, cmd);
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
    sendLastLed(id);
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
      } else if (o.type === "turn") headings.turned(o.payload.id, o.payload.dir);
      else if (o.type === "diag" && o.payload.docked) headings.docked(o.payload.id);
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
        const cmd = leds.get(id);
        sendLed(id, cmd ?? { cubeId: id, glyph: "off", color: "#000000", blink: false });
      }
  }

  function resendAll() {
    for (const id of leds.keys()) sendLastLed(id);
    if (lastFrame !== null) toPad(out.frame(lastFrame));
  }

  return {
    line(recvMs: number, text: string) {
      const l = parseLine(text);
      if (!l || l.k === "#") return;
      const now = l.k === "F" ? l.ms : recvMs + offset;
      if (l.k === "F") {
        offset = l.ms - recvMs;
        padMs = l.ms;
      }
      switch (l.k) {
        case "H":
          info = { padId: l.mac, fw: l.fw };
          resendAll();
          break;
        case "F":
          emit(identity.frame(l.ms, l.mv), true);
          emit(identity.tick(l.ms), false);
          endFinds();
          break;
        case "C": {
          if (!l.up) {
            slotOf.delete(l.slot);
            emit(identity.link(l.slot, null, now), false);
            break;
          }
          const id = cubeId(l.mac);
          slotOf.set(l.slot, id);
          emit(identity.link(l.slot, l.mac, now), false);
          sendLastLed(id);
          break;
        }
        case "E":
          emit(identity.event(l.slot, l.seq, l.ev, now), false);
          break;
        case "B":
          emit(identity.battery(l.slot, l.mv), false);
          break;
        case "A": {
          const id = slotOf.get(l.slot);
          if (!id) break;
          const a = (accs.get(id) ?? []).filter((x) => x.ms > l.ms - KEEP_A_MS);
          a.push({ ms: l.ms, ax: l.ax, ay: l.ay });
          accs.set(id, a);
          break;
        }
      }
    },
    led(cmd: LedCommand) {
      leds.set(cmd.cubeId, cmd);
      if (!finds.has(cmd.cubeId)) sendLed(cmd.cubeId, cmd);
    },
    padFrame(cells: string) {
      lastFrame = cells;
      toPad(out.frame(cells));
    },
    // 흰 깜빡임 2 s: 끝나면 마지막 led로 돌아간다(끝은 다음 F 줄에서 본다)
    find(id: string) {
      const base = leds.get(id);
      finds.set(id, padMs + FIND_MS);
      sendLed(id, { cubeId: id, glyph: base?.glyph ?? "on", color: "#FFFFFF", blink: true });
    },
    resendAll,
    // 포트가 끊겼다: 다시 붙어 H가 올 때까지 패드를 모르는 상태로(led·padFrame 기억은 남김)
    reset() {
      info = null;
      slotOf.clear();
    },
    info: () => info,
    cubes: () => identity.cubes(),
  };
}

// 기록된 줄(받은 시각 ms + 줄)을 차례로 먹인다. 시험과 --replay가 쓴다
export async function runFrom(lines: AsyncIterable<{ ms: number; line: string }>, send: (o: Out) => void) {
  const runner = createRunner(send);
  for await (const { ms, line } of lines) runner.line(ms, line);
  return runner;
}
