// core의 pic · picClear를 펌웨어 줄(pic · Y · pice · picx)로 나누어 보내고 G 결과를 돌려준다. 시각은 tick으로 받는다.
// 큐브는 led 명령을 받으면 장면 0을 지우므로, 장면 0 그림을 기억해 두고 led 대신 다시 올린다.
import { crc16, encodePic, PIC_CODE, rotatePic, type LedPic } from "../../../packages/protocol/src/pic";
import { ALL_SCENES, LIVE_SCENE } from "../../../packages/protocol/src/scenes";
import type { Deg } from "./heading";
import { out } from "./lines";

const TIMEOUT_MS = 30_000; // 실물 전송 시간을 재 보고 고친다
const TRIES = 2; // 실패하거나 시간이 넘으면 한 번 다시
const CHUNK = 64; // 펌웨어는 Y 줄 하나에 128바이트까지 받는다. 줄을 짧게 두려고 절반씩

type Result = { cubeId: string; scene: number; code: number };
type Job = { scene: number; pic?: LedPic }; // pic이 없으면 지우기(picx)
// dropped: 올리는 중에 지우거나 core가 새로 보낸 장면 0, core가 끊긴 올리기. held: 멈춘 동안 실패해 다시 올리기를 resume까지 미룸
type Wait = { job: Job; slot: number; tries: number; at?: number; dropped?: true; held?: true };
type Cube = { queue: Job[]; wait: Wait | null };

// 같은 큐브의 줄에서 앞에 설 차례: 모두 지우기 → 장면 0 → 캐릭터 장면(모두 지우기는 장면 0도 지운다)
const rank = (scene: number) => (scene === ALL_SCENES ? 0 : scene === LIVE_SCENE ? 1 : 2);

export function createPicQueue(o: {
  toPad(line: string): void;
  toCore(r: Result): void;
  slotFor(id: string): number | undefined;
  heading(id: string): Deg;
  ledLine(id: string): string | undefined; // 그 큐브의 마지막 led 줄(방향 반영), 없으면 undefined
  timeoutMs?: number;
  paused?(id: string): boolean; // true인 동안 그 큐브의 그림은 보내지 않고 줄에 둔다(펌웨어 올리기 중)
}) {
  const timeoutMs = o.timeoutMs ?? TIMEOUT_MS;
  const cubes = new Map<string, Cube>();
  const live = new Map<string, LedPic>(); // 큐브에 떠 있어야 할 장면 0(돌리기 전)
  // 마지막으로 올린 장면 0의 방향. 장면 0은 led · picx · 전원이 꺼질 때만 지워지므로 방향이 같으면 다시 올리지 않는다
  const sentDeg = new Map<string, Deg>();
  let now: number | undefined;
  let gotG = false; // 이 패드에서 G를 한 번이라도 받았나
  let unsupported = false; // 그림을 받지 못하는 펌웨어

  // 장면 0을 led 줄로 지운다. 펌웨어는 led 명령에서 장면 0을 지운다
  function showLed(id: string) {
    live.delete(id);
    const l = o.ledLine(id);
    if (l !== undefined) o.toPad(l);
  }
  // 장면 0은 picx 대신 led 줄로 바로 지운다(G가 없다). 다른 장면을 올리는 중이어도 기다리지 않는다.
  // 올리는 중인 장면 0은 G가 와도 그림을 되살리지 않게 표시한다
  function clearLive(id: string) {
    const c = cubes.get(id);
    if (c) {
      c.queue = c.queue.filter((j) => j.scene !== LIVE_SCENE);
      if (c.wait?.job.scene === LIVE_SCENE) c.wait.dropped = true;
    }
    showLed(id);
    o.toCore({ cubeId: id, scene: LIVE_SCENE, code: PIC_CODE.ok });
  }

  function finish(id: string, scene: number, code: number) {
    // 장면 0을 끝내 못 올렸으면 led로 돌아간다. 그대로 두면 그 큐브의 led 줄이 계속 막힌다
    const queued = cubes.get(id)?.queue.some((j) => j.scene === LIVE_SCENE);
    if (scene === LIVE_SCENE && code !== PIC_CODE.ok && !queued && live.has(id)) showLed(id);
    o.toCore({ cubeId: id, scene, code });
  }

  function upload(id: string, w: Wait) {
    const { job, slot } = w;
    if (!job.pic) return o.toPad(out.picClear(slot, job.scene));
    let pic = job.pic;
    // 장면 0만 큐브 방향만큼 돌린다. 캐릭터 장면은 놓인 방향과 상관없이 쓰인다
    if (job.scene === LIVE_SCENE) {
      const d = o.heading(id);
      sentDeg.set(id, d);
      pic = rotatePic(pic, d);
    }
    const b = encodePic(pic);
    o.toPad(out.picBegin(slot, job.scene, b.length, crc16(b)));
    for (let off = 0; off < b.length; off += CHUNK) o.toPad(out.picData(slot, off, b.subarray(off, off + CHUNK)));
    o.toPad(out.picEnd(slot, job.scene));
  }

  function next(id: string) {
    const c = cubes.get(id);
    while (c && !c.wait && c.queue.length > 0 && !o.paused?.(id)) {
      const job = c.queue.shift()!;
      const slot = o.slotFor(id);
      if (slot === undefined) {
        finish(id, job.scene, PIC_CODE.gone);
        continue;
      }
      c.wait = { job, slot, tries: 1, at: now };
      upload(id, c.wait);
    }
  }

  function add(id: string, job: Job) {
    if (job.scene === LIVE_SCENE && job.pic) live.set(id, job.pic);
    if (unsupported) return finish(id, job.scene, PIC_CODE.unsupported);
    const c = cubes.get(id) ?? { queue: [], wait: null };
    cubes.set(id, c);
    // 줄에 선 같은 장면은 새 것으로 바꾼다(앞 것은 어차피 덮인다)
    const same = c.queue.findIndex((j) => j.scene === job.scene);
    if (same >= 0) c.queue[same] = job;
    else {
      const at = c.queue.findIndex((j) => rank(j.scene) > rank(job.scene));
      c.queue.splice(at < 0 ? c.queue.length : at, 0, job);
    }
    next(id);
  }

  function settle(id: string, c: Cube, code: number) {
    const w = c.wait!;
    if (w.dropped) {
      // 큐브가 받아 장면 0이 생겼을 수 있어 led로 다시 지운다(새 그림이 줄에 있으면 그것이 덮는다)
      c.wait = null;
      if (w.job.scene === LIVE_SCENE && !live.has(id)) showLed(id);
      next(id);
      return;
    }
    if (code !== PIC_CODE.ok && w.tries < TRIES) {
      w.tries++;
      w.at = now;
      // 펌웨어를 올리는 큐브에는 보내지 않는다: resume이 다시 올린다
      if (o.paused?.(id)) w.held = true;
      else upload(id, w);
      return;
    }
    c.wait = null;
    finish(id, w.job.scene, code);
    next(id);
  }

  // 그림을 받지 못하는 펌웨어: 기다리던 것을 모두 알리고, 패드가 바뀔 때까지 보내지 않는다
  function giveUp() {
    unsupported = true;
    const all = [...cubes];
    cubes.clear();
    for (const [id, c] of all)
      for (const j of [...(c.wait && !c.wait.dropped ? [c.wait.job] : []), ...c.queue])
        finish(id, j.scene, PIC_CODE.unsupported);
  }

  function reshow(id: string) {
    const pic = live.get(id);
    if (pic && o.slotFor(id) !== undefined && sentDeg.get(id) !== o.heading(id)) add(id, { scene: LIVE_SCENE, pic });
  }

  return {
    pic(cmd: { cubeId: string; scene: number; pic: LedPic }) {
      // core는 장면 0 결과를 기다리는 동안 새 장면 0을 보내지 않으므로 올리는 중인 장면 0은 스스로 다시 올렸거나 core가 잊은 것이다.
      // 그 G가 core의 새 기다림을 끝내지 않게 알리지 않는다(새 그림이 줄에 있어 led로 돌아가지도 않는다)
      const w = cubes.get(cmd.cubeId)?.wait;
      if (cmd.scene === LIVE_SCENE && w?.job.scene === LIVE_SCENE) w.dropped = true;
      add(cmd.cubeId, { scene: cmd.scene, pic: cmd.pic });
    },
    clear(cmd: { cubeId: string; scene: number }) {
      // led 줄만 보내므로 그림을 못 받는 패드에서도 된다
      if (cmd.scene === LIVE_SCENE) return clearLive(cmd.cubeId);
      add(cmd.cubeId, { scene: cmd.scene });
      // 모두 지우기는 장면 0도 지우므로 기억한 장면 0을 그 뒤에 다시 올린다
      if (cmd.scene !== ALL_SCENES) return;
      sentDeg.delete(cmd.cubeId);
      reshow(cmd.cubeId);
    },
    hasLive: (id: string) => live.has(id),
    // 멈췄던 큐브를 다시 보낸다. 멈춘 동안 올리던 것의 기다림은 지금부터 새로 잰다
    resume(id: string) {
      const c = cubes.get(id);
      const w = c?.wait;
      if (w) w.at = now;
      if (w?.held && !o.paused?.(id)) {
        delete w.held;
        if (w.dropped) return settle(id, c!, PIC_CODE.ok); // core가 끊겨 버린 것은 다시 올리지 않는다
        upload(id, w);
      }
      next(id);
    },
    reshow,
    // 장면 0이 지워졌거나 다른(다시 켜진) 큐브일 수 있다: 다음 reshow는 같은 방향이어도 올린다
    forget(id: string) {
      sentDeg.delete(id);
    },
    result(slot: number, scene: number, code: number) {
      gotG = true;
      for (const [id, c] of cubes) if (c.wait?.slot === slot && c.wait.job.scene === scene) return settle(id, c, code);
    },
    tick(nowMs: number) {
      now = nowMs;
      for (const [id, c] of cubes) {
        const w = c.wait;
        if (!w || w.held || o.paused?.(id)) continue; // 미뤄 둔 다시 올리기는 보낸 것이 없어 재지 않는다
        // 첫 tick 전에 보낸 것은 지금부터 잰다
        if (w.at === undefined) w.at = nowMs;
        if (nowMs - w.at < timeoutMs) continue;
        if (!gotG && w.tries >= TRIES) return giveUp();
        settle(id, c, PIC_CODE.timeout);
      }
    },
    cubeDown(id: string) {
      cubes.delete(id);
      live.delete(id);
      sentDeg.delete(id);
    },
    // core가 끊겼다: 다시 붙는 core는 기다림 · 장면 0 기억을 새로 시작해 모두 다시 보낸다.
    // 앞 core의 올리기는 알리지 않고 버린다(그 G가 새 core의 같은 장면 기다림을 끝내지 않게)
    coreLost() {
      for (const c of cubes.values()) {
        c.queue = [];
        if (c.wait) c.wait.dropped = true;
      }
      live.clear();
    },
    // 장면 0 기억은 남긴다: 큐브는 그대로라 다시 붙을 때 올린다
    padRestarted() {
      cubes.clear();
      sentDeg.clear();
      now = undefined;
      gotG = false;
      unsupported = false;
    },
  };
}
