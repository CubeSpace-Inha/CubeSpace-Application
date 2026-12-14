// 빛점과 큐브 BLE 사건을 짝지어 "이 빛이 어느 큐브인가"를 정한다. 순수 함수만 둔다.
// 시간은 전부 인자로 받고, 프레임 ms와 nowMs는 같은 시계여야 한다(tracker.hold도 같은 가정).
import type { PadCube, PadToCore } from "../../../packages/protocol/src/pad";
import { cubeId, out, type BattState, type DialLevel } from "./lines";
import { sensorXy } from "./tracker";

export type Out =
  | { to: "pad"; line: string }
  | { to: "core"; type: "cube"; payload: { id: string; xy: [number, number] | null; lifted?: true } }
  | { to: "core"; type: "dial"; payload: { id: string; level: DialLevel } }
  | { to: "core"; type: "tap"; payload: { id: string } }
  | { to: "core"; type: "tap1"; payload: { id: string } }
  | { to: "core"; type: "tap3"; payload: { id: string } }
  | { to: "core"; type: "padButton"; payload: Record<string, never> }
  | { to: "core"; type: "sync" }
  | { to: "core"; type: "stats"; payload: { placeMs: number } }
  | { to: "core"; type: "sensors"; payload: { mv: number[]; peak: number[] } }
  | { to: "core"; type: "picResult"; payload: { cubeId: string; scene: number; code: number } }
  | { to: "core"; type: "version"; payload: Extract<PadToCore, { type: "version" }>["payload"] }
  | { to: "core"; type: "otaProgress"; payload: Extract<PadToCore, { type: "otaProgress" }>["payload"] }
  | { to: "core"; type: "otaResult"; payload: Extract<PadToCore, { type: "otaResult" }>["payload"] }
  | {
      to: "core";
      type: "diag";
      payload: {
        id: string;
        rssi: null;
        battPct: number | null;
        docked?: boolean;
        charging?: boolean;
        lowVolt?: boolean;
        asleep?: boolean;
      };
    };

const PAIR_WINDOW_MS = 1500;
// 놓으면 빛은 0.1~0.15 s 안에 보인다. 이보다 벌어진 빛 하나 + placed 하나는 다른 큐브(책상 큐브 + 아직 무선 없는 큐브)일 수 있어 식별한다
const PAIR_DIRECT_MS = 250;
const PAIR_SETTLE_MS = 300;
const IDENT_OFF_MS = 200;
const IDENT_DARK_FRAMES = 2; // 200 ms 동안 끈다. 50 ms짜리 한 프레임의 잡음은 식별 증거에서 뺀다.
// 한 번에 한 큐브만 끄고, 줄이 늦게 닿아도(1 s까지) 꺼졌다 돌아오는 것을 이 창 안에서 보도록 기다린다.
// 1 s보다 늦게 닿으면 막지 못한다: 1.2~1.4 s는 자리를 못 잡고(바뀌지는 않음), 1.5 s부터는 다음 창에 섞여 바뀔 수 있다(패드가 전달을 알려 줘야 고쳐짐)
const IDENT_DELIVERY_MS = 1000;
const IDENT_WINDOW_MS = IDENT_OFF_MS + IDENT_DELIVERY_MS + 150;
const HOLD_EXTRA_MS = 300; // 어두워진 동안 빛이 사라짐으로 세어지지 않게 창보다 길게
const RETRY_GAP_MS = 500;
const MAX_TRIES = 3;
const ABSORBED_WAIT_MS = 500; // 배경이 된 빛이 있으면 1.5 s를 다 기다리지 않는다(5 s 안에 ack가 가야 적외선이 안 꺼짐)
const ABSORBED_LIFE_MS = 5000; // 빛이 처음 보이고 5 s 넘게 ack가 없으면 큐브가 적외선을 꺼 다시 돌아올 수 없다(6.1)
// 첫 프레임에 이미 있던 빛(재시작 전에 인식된 큐브)을 기억하는 시간. 큐브 6개가 다시 붙어 식별되기(약 12 s)에 넉넉하고,
// 큐브가 아닌 밝은 자리(주변광)를 오래 들고 있지 않게 짧게 둔다. 지나면 두 번 식별할 뿐 틀리지는 않는다
const FIRST_LIFE_MS = 20_000;
const LIFT_NULL_MS = 3500; // 빛을 모르는 채 뜬 큐브: 적외선 3 s 뒤에도 안 보이면 내린 것
// S1이 눌린 채 빛을 잃은 큐브의 자리를 비우기까지. 배터리가 다 돼 꺼진 큐브는 빛을 잃고 감시 시간(2 s) 뒤 C,down이 오므로
// 그보다 길게 기다려 가장자리 밖으로 밀린 것(무선 그대로)과 가른다
const VACATE_MS = 3000;
const TRAIL = 8;
const MERGE_SHIFT_MM = 4; // 합쳐졌다면 남은 빛이 사라진 빛 쪽으로 이만큼은 끌려온다
const MOVE_MM = 2;
const HALF_CELL_MM = 8.3335;
const MERGE_MM = 60; // 붙은 두 큐브(35 mm)가 한 빛으로 합쳐졌다고 볼 거리

type Xy = [number, number];
type SpotView = { key: number; xy: Xy; seen: boolean; missed: number; peak: number };
type Cube = {
  id: string;
  slot: number | null;
  spotKey: number | null; // 이 큐브의 빛. 연결이 끊겨도 빛이 보이는 한 유지(6.7)
  sentXy: Xy | null; // core가 아는 자리
  battPct: number | null;
  docked: boolean;
  charging: boolean;
  lifted: boolean;
  trail: Xy[]; // 최근 프레임의 빛 자리
  lowVolt: boolean;
  asleep: boolean;
};
type Slot = {
  id: string;
  pressed: boolean; // S1 눌림(placed 뒤 removed 전)
  seated: boolean; // 빛과 짝이 맞아 자리를 잡음
  since: number; // 기다림 시작(placed 또는 빛을 잃은 때)
  needIdent: boolean; // 여럿이 섞였던 적이 있어 짝짓기로 못 정함
  parked: boolean; // 식별이 실패해 새 사건 전까지 쉼
  merged: boolean; // 다른 큐브와 한 빛으로 합쳐짐: 떨어지면 식별
  tries: number; // 실패한 식별 횟수
  retryAt: number;
  liftedAt: number; // 빛을 모른 채 뗀 때(0 = 아님)
  confirm: number | null; // 새 빛 하나만 보여 확인 식별 중인 그 빛의 key: 같은 빛이 꺼졌다 돌아와야 짝
  alone: number | null; // 합쳐진 빛이 없어진 때(null = 아직 있음)
  mergedKey: number | null; // 합쳐진 빛의 key(함께 밀려도 따라간다). 잠깐 잃으면 마지막 자리 곁의 빛으로 잇는다
  mergedXy: Xy | null; // 합쳐진 빛의 마지막 자리
};
type Orphan = { since: number; needIdent: boolean };
type Ident = {
  slot: number;
  end: number;
  lit: Set<number>; // 이 창 안에서 켜져 있던 빛
  dark: Set<number>; // 켜져 있다가 이 창 안에서 꺼진 빛
  back: Set<number>; // 꺼졌다 이 창 안에서 돌아온 빛(배경이 된 자리에서 다시 생긴 빛 포함)
  born: Set<number>;
  dirty: boolean; // 식별 중 다른 슬롯의 placed·연결·removed가 있었다
};

const dist = (a: Xy, b: Xy) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// 작은 이동이 시작되거나 방향이 뒤집힌 첫 프레임은 두 관측을 평균해 교번 잡음을 줄인다.
// 같은 방향으로 계속 밀거나 한 번에 반 칸(약 8 mm) 이상 밀면 이번 좌표를 그대로 보낸다.
function movementXy(trail: Xy[], xy: Xy): Xy {
  const previous = trail.at(-1);
  if (!previous) return xy;
  const dx = xy[0] - previous[0];
  const dy = xy[1] - previous[1];
  const before = trail.at(-2);
  if (
    Math.hypot(dx, dy) > HALF_CELL_MM ||
    (before && dx * (previous[0] - before[0]) + dy * (previous[1] - before[1]) > 0)
  )
    return xy;
  return [previous[0] + dx / 2, previous[1] + dy / 2];
}

const nearestCell = (xy: Xy) => {
  let best = 0;
  for (let i = 1; i < 77; i++)
    if (dist(sensorXy(Math.floor(i / 11), i % 11), xy) < dist(sensorXy(Math.floor(best / 11), best % 11), xy)) best = i;
  return best;
};

export function createIdentity(tracker: ReturnType<typeof import("./tracker").createTracker>) {
  const cubes = new Map<string, Cube>();
  const slots = new Map<number, Slot>();
  const stat = new Map<number, { events: number; missed: number; lastSeq: number | null }>();
  const owners = new Map<number, string>(); // 빛 key → 큐브 id
  const orphans = new Map<number, Orphan>();
  let spots = new Map<number, SpotView>();
  let ident: Ident | null = null;
  let lastArrival = -Infinity; // 마지막 placed나 새 빛
  // 배경으로 삼은 빛 자리: 적외선이 꺼지면 배경이 내려가 다시 생긴 빛으로 돌아온다. cell의 값이 drop 넘게 떨어지면 빛이 떠난 것
  // darkFrames는 식별 창의 연속 꺼짐 프레임 수다. 문턱을 채운 자리는 다시 켜질 때까지 기억한다.
  let absorbed: { xy: Xy; until: number; cell: number; level: number; drop: number; darkFrames: number }[] = [];
  let lastMv: number[] = [];
  let first = true;
  let now = 0;

  const cubeMsg = (c: Cube, xy: Xy | null, lifted = false): Out => ({
    to: "core",
    type: "cube",
    payload: { id: c.id, xy, ...(lifted ? { lifted: true as const } : {}) },
  });
  // 늘 그 큐브의 표시를 모두 싣는다: core는 없는 표시를 거짓으로 읽으므로 B 줄 하나가 저전압 · 도크를 지우면 안 된다
  const diag = (c: Cube): Out => ({
    to: "core",
    type: "diag",
    payload: {
      id: c.id,
      rssi: null,
      battPct: c.battPct,
      ...(c.docked ? { docked: true } : {}),
      ...(c.charging ? { charging: true } : {}),
      ...(c.lowVolt ? { lowVolt: true } : {}),
      ...(c.asleep ? { asleep: true } : {}),
    },
  });
  const arrive = () => {
    lastArrival = now;
    for (const s of slots.values()) s.parked = false;
  };
  // 가장 최근에 놓인 큐브부터: 책상 큐브가 늦게 연결된 큐브의 5 s를 잡아먹지 않게
  const waiters = () =>
    [...slots.entries()]
      .filter(([, s]) => s.pressed && !s.seated)
      .sort((a, b) => b[1].since - a[1].since || a[0] - b[0]);
  // 주인이 없거나, 주인이 연결이 끊겨 자리를 못 지키는 빛
  const isFree = (key: number) => {
    const owner = owners.get(key);
    if (!owner) return orphans.has(key);
    const c = cubes.get(owner)!;
    return c.slot === null || !slots.get(c.slot)!.seated;
  };

  function nullCube(c: Cube, o: Out[]) {
    if (c.sentXy !== null) o.push(cubeMsg(c, null));
    c.sentXy = null;
    c.lifted = false;
  }

  function seat(slotNo: number, key: number, o: Out[]) {
    const s = slots.get(slotNo)!;
    const c = cubes.get(s.id)!;
    // 진단: 놓임 · 빛 중 먼저 온 때부터 자리를 정하기까지(설정 > 테스트)
    const start = Math.min(s.since, orphans.get(key)?.since ?? s.since);
    if (now - start >= 0 && now - start < 30_000)
      o.push({ to: "core", type: "stats", payload: { placeMs: now - start } });
    const prev = owners.get(key);
    if (prev && prev !== c.id) {
      const pc = cubes.get(prev)!;
      pc.spotKey = null;
      nullCube(pc, o);
    }
    if (c.spotKey !== null && c.spotKey !== key) {
      owners.delete(c.spotKey);
      if (spots.has(c.spotKey)) orphans.set(c.spotKey, { since: now, needIdent: false });
    }
    owners.set(key, c.id);
    orphans.delete(key);
    c.spotKey = key;
    c.trail = [];
    c.lifted = false;
    s.seated = true;
    s.merged = false;
    s.alone = null;
    s.mergedKey = null;
    s.needIdent = false;
    c.sentXy = spots.get(key)!.xy;
    o.push({ to: "pad", line: out.ack(slotNo) }, cubeMsg(c, c.sentXy));
  }

  function startIdent(slotNo: number, o: Out[]) {
    for (const a of absorbed) a.darkFrames = 0;
    ident = {
      slot: slotNo,
      end: now + IDENT_WINDOW_MS,
      lit: new Set(),
      dark: new Set(),
      back: new Set(),
      born: new Set(),
      dirty: false,
    };
    for (const [key, sp] of spots)
      if (isFree(key)) {
        tracker.hold(key, IDENT_WINDOW_MS + HOLD_EXTRA_MS, now);
        if (sp.seen) ident.lit.add(key);
      }
    o.push({ to: "pad", line: out.ident(slotNo, IDENT_OFF_MS) });
  }

  // 지금 창의 증거: 돌아와 보이는 빛(backs)과 꺼진 채 아직 안 돌아온 빛(pending)
  function evidence(id: Ident) {
    const free = (k: number) => spots.has(k) && isFree(k);
    const backs = [...id.back].filter((k) => free(k) && spots.get(k)!.seen);
    const pending = [...id.dark].filter((k) => free(k) && !id.back.has(k));
    return { backs, pending };
  }

  // 꺼졌다 돌아온 빛이 하나뿐이고 더 기다릴 빛이 없으면 창을 일찍 닫는다(다른 슬롯의 사건이 끼면 끝까지 기다려 늦은 꺼짐을 넘기지 않음).
  // 빛 없는 창은 일찍 닫지 않는다: 1 s 넘게 늦은 꺼짐이 다음 창에 섞이는 폭이 넓어진다
  function done(id: Ident) {
    const s = slots.get(id.slot);
    if (!s || !s.pressed || s.seated) return true;
    if (id.dirty) return false;
    const { backs, pending } = evidence(id);
    return backs.length === 1 && !pending.length && (s.confirm === null || s.confirm === backs[0]);
  }

  function finishIdent(o: Out[]) {
    const id = ident!;
    ident = null;
    const s = slots.get(id.slot);
    if (!s || !s.pressed || s.seated) return;
    // 다른 큐브가 놓이는 중이면 새 빛이 누구 것인지 모르니 결과를 버리고 다시 한다
    if (id.dirty) {
      s.retryAt = now + RETRY_GAP_MS;
      return;
    }
    // 한 번에 한 큐브만 끄므로 이 창 안에서 꺼졌다 돌아온 빛 하나가 그 큐브다(들려 나간 빛은 안 돌아온다)
    const { backs } = evidence(id);
    const key = backs[0];
    if (backs.length === 1 && (s.confirm === null || s.confirm === key)) {
      seat(id.slot, key!, o);
      s.tries = 0;
      s.confirm = null;
      return;
    }
    // 새로 나타난 빛 하나만 보이면 다른 큐브의 빛일 수 있어 한 번 더 식별해 그 빛이 꺼졌다 돌아오는지 본다
    const born = [...id.born].filter((k) => spots.has(k) && isFree(k));
    if (!backs.length && s.confirm === null && born.length === 1) {
      s.confirm = born[0]!;
      s.retryAt = now;
      return;
    }
    s.confirm = null;
    if (++s.tries < MAX_TRIES) {
      s.retryAt = now + RETRY_GAP_MS;
      return;
    }
    s.parked = true;
    // 자리를 모르는 큐브(책상 등)는 인식을 풀어 적외선을 끄고 잠들 수 있게 한다. 새 placed · 새 빛이 오면 다시 식별한다.
    // 자리를 지키는 큐브(합쳐짐 등)는 풀지 않는다: 적외선이 꺼지면 패드 위 큐브가 사라진다
    if (cubes.get(s.id)!.sentXy === null) o.push({ to: "pad", line: out.unlink(id.slot) });
  }

  function resolve(o: Out[]) {
    if (ident) {
      if (now >= ident.end || done(ident)) finishIdent(o);
      return;
    }
    const W = waiters();
    const O = [...orphans.entries()];
    if (W.length > 1) for (const [, s] of W) s.needIdent = true;
    if (O.length > 1) for (const [, r] of O) r.needIdent = true;

    if (W.length === 0)
      for (const [key, r] of O)
        if (now - r.since > PAIR_WINDOW_MS) {
          const sp = spots.get(key);
          if (sp) {
            const cell = nearestCell(sp.xy);
            absorbed.push({
              xy: sp.xy,
              until: r.since + ABSORBED_LIFE_MS,
              cell,
              level: lastMv[cell]!,
              drop: sp.peak / 2,
              darkFrames: 0,
            });
          }
          tracker.absorb(key);
          orphans.delete(key);
          spots.delete(key);
        }

    // 빛을 잃고 3 s 안에 새 빛이 없는데 무선은 그대로면 패드 밖으로 밀린 것: 적외선을 끄게 인식도 푼다.
    // 합쳐진 큐브는 합쳐진 빛이 있는 동안(함께 밀려 옮겨 가도) 섞여 있으니 기다리고, 그 빛이 없어진 때부터 센다.
    // 식별 중에는 여기 오지 않는다(식별로 끈 빛을 사라짐으로 보지 않게)
    for (const [slotNo, s] of W) {
      const c = cubes.get(s.id)!;
      if (c.spotKey !== null || c.sentXy === null) continue;
      if (s.merged) {
        // 보이는지로 본다: 식별이 잇달아 돌면 안 보이는 빛도 붙잡혀(hold) 남아 있다
        let sp = s.mergedKey === null ? undefined : spots.get(s.mergedKey);
        if (!sp?.seen) {
          const at = sp?.xy ?? s.mergedXy;
          sp = at ? [...spots.values()].find((x) => x.seen && dist(x.xy, at) <= tracker.joinMm) : undefined;
          if (sp) s.mergedKey = sp.key;
        }
        if (sp?.seen) {
          s.mergedXy = sp.xy;
          s.alone = null;
          continue;
        }
        s.alone ??= now;
      }
      if (now - (s.merged ? s.alone! : s.since) >= VACATE_MS) {
        o.push({ to: "pad", line: out.unlink(slotNo) });
        nullCube(c, o);
      }
    }

    for (const [slotNo, s] of slots) {
      const c = cubes.get(s.id)!;
      if (s.liftedAt && !s.seated && !s.pressed && c.spotKey === null && now - s.liftedAt >= LIFT_NULL_MS) {
        s.liftedAt = 0;
        o.push({ to: "pad", line: out.unlink(slotNo) });
        nullCube(c, o);
      }
    }

    if (now - lastArrival < PAIR_SETTLE_MS) return;
    const O2 = [...orphans.entries()];
    if (W.length === 1 && O2.length === 1) {
      const [slotNo, s] = W[0]!;
      const [key, r] = O2[0]!;
      const c = cubes.get(s.id)!;
      if (
        !s.needIdent &&
        !r.needIdent &&
        !s.merged &&
        c.spotKey === null &&
        Math.abs(s.since - r.since) <= PAIR_DIRECT_MS
      ) {
        seat(slotNo, key, o);
        return;
      }
    }
    for (const [slotNo, s] of W) {
      if (s.parked || now < s.retryAt) continue;
      const c = cubes.get(s.id)!;
      const hasFree = [...spots.keys()].some(isFree);
      // 빛이 아직 안 보이면 1.5 s 기다린 뒤에만 식별한다(꺼 둔 빛은 배경이라 안 보일 수 있음)
      const wait = absorbed.length ? ABSORBED_WAIT_MS : PAIR_WINDOW_MS;
      if (hasFree || c.spotKey !== null || now - s.since >= wait) {
        startIdent(slotNo, o);
        return;
      }
    }
  }

  function link(slotNo: number, mac: string | null, nowMs: number): Out[] {
    now = nowMs;
    const o: Out[] = [];
    if (ident && mac && slotNo !== ident.slot) ident.dirty = true;
    const old = slots.get(slotNo);
    if (old) {
      cubes.get(old.id)!.slot = null;
      slots.delete(slotNo);
    }
    if (mac) {
      const id = cubeId(mac);
      let c = cubes.get(id);
      // 빛 없이 자리만 지키던 큐브(빛을 잃은 뒤 무선이 끊김)가 다시 붙었다: 패드 위라면 placed로 다시 맞추므로 먼저 비운다.
      // 끊긴 동안의 일이라 core는 창을 내리지 않는다
      if (c && c.spotKey === null && c.sentXy !== null) nullCube(c, o);
      if (!c)
        cubes.set(
          id,
          (c = {
            id,
            slot: null,
            spotKey: null,
            sentXy: null,
            battPct: null,
            docked: false,
            charging: false,
            lifted: false,
            trail: [],
            lowVolt: false,
            asleep: false,
          }),
        );
      if (c.slot !== null) slots.delete(c.slot);
      c.slot = slotNo;
      c.docked = c.charging = c.lowVolt = c.asleep = false;
      slots.set(slotNo, {
        id,
        pressed: false,
        seated: false,
        since: now,
        needIdent: false,
        parked: false,
        merged: false,
        tries: 0,
        retryAt: 0,
        liftedAt: 0,
        confirm: null,
        alone: null,
        mergedKey: null,
        mergedXy: null,
      });
      const st = stat.get(slotNo) ?? { events: 0, missed: 0, lastSeq: null };
      st.lastSeq = null;
      stat.set(slotNo, st);
    }
    o.push({ to: "core", type: "sync" });
    resolve(o);
    return o;
  }

  // 큐브 seq는 사건(E)·다이얼(D)·배터리(B)가 같이 쓴다: 빠진 수를 센다
  // 순번은 uint8이라 255 다음은 0이다. 같은 순번이 또 오면(패드가 두 번 낸 줄) 사건이 아니라 false
  function counted(slotNo: number, seq: number): boolean {
    const st = stat.get(slotNo) ?? { events: 0, missed: 0, lastSeq: null };
    stat.set(slotNo, st);
    const gap = st.lastSeq === null ? 1 : (seq - st.lastSeq + 256) % 256;
    if (gap === 0) return false;
    st.events++;
    st.missed += gap - 1;
    st.lastSeq = seq;
    return true;
  }

  function event(slotNo: number, seq: number, ev: string, nowMs: number): Out[] {
    now = nowMs;
    const o: Out[] = [];
    const s = counted(slotNo, seq) ? slots.get(slotNo) : undefined;
    if (s) {
      const c = cubes.get(s.id)!;
      switch (ev) {
        case "placed":
          arrive();
          if (ident && ident.slot !== slotNo) ident.dirty = true;
          s.pressed = true;
          s.tries = 0;
          s.retryAt = 0;
          s.liftedAt = 0;
          s.confirm = null;
          if (s.seated && c.lifted) {
            c.lifted = false;
            o.push(cubeMsg(c, c.sentXy));
          } else if (!s.seated) {
            s.since = now;
            s.parked = false;
            c.lifted = false;
          }
          break;
        case "removed":
          if (ident && ident.slot !== slotNo) ident.dirty = true;
          s.pressed = false;
          s.parked = false;
          if (!s.seated) {
            const own = c.spotKey !== null && spots.get(c.spotKey)?.seen;
            if (c.sentXy !== null && (s.merged || own)) {
              // 합쳐졌거나 빛이 아직 보이면 살짝 든 것(6.3·6.6)
              c.lifted = true;
              s.liftedAt = now;
              o.push(cubeMsg(c, c.sentXy, true));
            } else if (c.sentXy !== null) {
              // 기다리던 큐브가 떼졌다: 빛이 없으니 밖으로 뺀 것
              o.push({ to: "pad", line: out.unlink(slotNo) });
              nullCube(c, o);
            }
          } else {
            const sp = spots.get(c.spotKey!);
            if (sp?.seen) {
              c.lifted = true;
              c.sentXy = sp.xy;
              o.push(cubeMsg(c, sp.xy, true));
            }
          }
          break;
        case "tap1":
          if (s.seated) o.push({ to: "core", type: "tap1", payload: { id: c.id } });
          break;
        case "tap2":
          if (s.seated) o.push({ to: "core", type: "tap", payload: { id: c.id } });
          break;
        case "tap3":
          if (s.seated) o.push({ to: "core", type: "tap3", payload: { id: c.id } });
          break;
        case "dock":
          // 큐브는 잠들어 충전 끝을 모르므로 도크 위 = 충전 중
          c.docked = c.charging = true;
          o.push(diag(c));
          break;
        case "lowbatt":
          c.lowVolt = true;
          o.push(diag(c));
          break;
        case "sleep":
          c.asleep = true;
          o.push(diag(c));
          break;
      }
    }
    resolve(o);
    return o;
  }

  // 0이 아닌 단계는 자리 잡은 큐브만(누구인지 모르는 빛의 큐브가 목록을 열면 안 된다).
  // 0은 연결된 큐브면 늘 보낸다: 넘기는 중에 자리를 잃은 큐브의 0이 빠지면 목록이 끝없이 넘어간다
  function dialed(slotNo: number, seq: number, level: DialLevel, nowMs: number): Out[] {
    now = nowMs;
    const o: Out[] = [];
    const s = counted(slotNo, seq) ? slots.get(slotNo) : undefined;
    if (s && (s.seated || level === 0)) o.push({ to: "core", type: "dial", payload: { id: s.id, level } });
    resolve(o);
    return o;
  }

  // %는 큐브가 자기 전압 표로 낸 값을 그대로 쓴다(B 줄의 mV는 기록에만 남는다)
  function battery(slotNo: number, seq: number, pct: number, state: BattState): Out[] {
    const s = counted(slotNo, seq) ? slots.get(slotNo) : undefined;
    if (!s) return [];
    const c = cubes.get(s.id)!;
    c.battPct = pct;
    c.docked = c.charging = state === 1;
    return [diag(c)];
  }

  function frame(ms: number, mv: number[]): Out[] {
    now = ms;
    const o: Out[] = [];
    const r = tracker.frame(ms, mv);
    spots = new Map(r.spots.map((sp) => [sp.key, sp]));
    lastMv = mv;
    // 식별로 끈 게 아닌데 배경 자리 값이 떨어지면 그 빛은 떠났다
    absorbed = absorbed.filter((a) => ms < a.until && (ident !== null || mv[a.cell]! >= a.level - a.drop));
    if (ident)
      for (const a of absorbed)
        if (a.darkFrames < IDENT_DARK_FRAMES) a.darkFrames = mv[a.cell]! < a.level - a.drop ? a.darkFrames + 1 : 0;
    // 첫 프레임은 통째로 배경이 된다. 그 빛도 배경이 된 빛처럼 기억해야 식별로 꺼졌다 돌아올 때 한 번에 짝짓는다
    if (first) {
      first = false;
      for (const p of tracker.peaks(mv)) {
        const cell = nearestCell(p.xy);
        absorbed.push({ xy: p.xy, until: ms + FIRST_LIFE_MS, cell, level: mv[cell]!, drop: p.peak / 2, darkFrames: 0 });
      }
    }

    for (const sp of r.born) {
      orphans.set(sp.key, { since: ms, needIdent: false });
      // 배경이 된 자리에서 다시 생긴 빛은 꺼졌다 돌아온 빛이다. 붙어 놓인 이웃(35 mm)의 자리는 남기게 가장 가까운 하나만 쓴다.
      // 식별 중에는 이 창에서 실제로 꺼졌던 자리만 친다: 안 꺼진 밝은 자리(주변광) 곁에 새로 놓인 큐브를 돌아온 빛으로 보면 남의 자리를 준다
      let at = -1;
      absorbed.forEach((a, i) => {
        const d = dist(a.xy, sp.xy);
        if (
          (!ident || a.darkFrames >= IDENT_DARK_FRAMES) &&
          d <= tracker.joinMm &&
          (at < 0 || d < dist(absorbed[at]!.xy, sp.xy))
        )
          at = i;
      });
      if (at >= 0) absorbed.splice(at, 1);
      if (ident) {
        (at >= 0 ? ident.back : ident.born).add(sp.key);
        tracker.hold(sp.key, ident.end - ms + HOLD_EXTRA_MS, ms);
      }
      arrive();
    }

    for (const sp of r.lost) {
      orphans.delete(sp.key);
      const owner = owners.get(sp.key);
      if (!owner) continue;
      owners.delete(sp.key);
      const c = cubes.get(owner)!;
      c.spotKey = null;
      const s = c.slot === null ? undefined : slots.get(c.slot);
      if (!s || !s.seated) {
        if (s) o.push({ to: "pad", line: out.unlink(c.slot!) });
        nullCube(c, o);
      } else if (!s.pressed) {
        o.push({ to: "pad", line: out.unlink(c.slot!) });
        s.seated = false;
        nullCube(c, o);
      } else {
        s.seated = false;
        s.since = ms;
        s.parked = false;
        // 이웃 빛 곁에서 사라지고 이웃 빛이 이쪽으로 끌려왔으면 한 빛으로 합쳐진 것: 둘 다 자리를 잠시 비우고 떨어지면 식별.
        // 끌려오지 않았으면 그냥 사라진 것(패드 가장자리 등)이라 이웃은 건드리지 않는다
        const near = [...spots.values()].find((x) => {
          const oc = owners.get(x.key);
          if (!oc || dist(x.xy, sp.xy) > MERGE_MM) return false;
          const oq = cubes.get(oc)!;
          if (oq.slot === null || !slots.get(oq.slot)!.seated || oq.trail.length < 3) return false;
          const t0 = oq.trail[0]!;
          const sh: Xy = [x.xy[0] - t0[0], x.xy[1] - t0[1]];
          return (
            Math.hypot(sh[0], sh[1]) >= MERGE_SHIFT_MM && sh[0] * (sp.xy[0] - t0[0]) + sh[1] * (sp.xy[1] - t0[1]) > 0
          );
        });
        if (near) {
          s.merged = true;
          s.alone = null;
          s.mergedKey = near.key;
          s.mergedXy = near.xy;
          const sc = cubes.get(owners.get(near.key)!)!;
          const ss = slots.get(sc.slot!)!;
          ss.seated = false;
          ss.merged = true;
          ss.alone = null;
          ss.mergedKey = near.key;
          ss.mergedXy = near.xy;
          ss.since = ms;
          ss.parked = false;
          owners.delete(near.key);
          sc.spotKey = null;
          orphans.set(near.key, { since: ms, needIdent: true });
        }
      }
    }

    for (const sp of spots.values()) {
      if (ident && isFree(sp.key)) {
        if (sp.missed >= IDENT_DARK_FRAMES && ident.lit.has(sp.key)) ident.dark.add(sp.key);
        else if (sp.seen && ident.dark.has(sp.key)) ident.back.add(sp.key);
        else if (sp.seen) ident.lit.add(sp.key);
      }
      const owner = owners.get(sp.key);
      if (!owner || !sp.seen) continue;
      const c = cubes.get(owner)!;
      const xy = movementXy(c.trail, sp.xy);
      c.trail.push(sp.xy);
      if (c.trail.length > TRAIL) c.trail.shift();
      const s = c.slot === null ? undefined : slots.get(c.slot);
      if (s?.seated && !s.pressed && !c.lifted) {
        c.lifted = true;
        c.sentXy = sp.xy;
        o.push(cubeMsg(c, sp.xy, true));
      } else if (c.sentXy === null || dist(c.sentXy, xy) > MOVE_MM) {
        c.sentXy = xy;
        o.push(cubeMsg(c, xy, c.lifted));
      }
    }

    resolve(o);
    return o;
  }

  function tick(nowMs: number): Out[] {
    now = nowMs;
    const o: Out[] = [];
    resolve(o);
    return o;
  }

  function cubesList(): PadCube[] {
    return [...cubes.values()].map((c) => ({
      id: c.id,
      xy: c.sentXy,
      link: c.slot === null ? ("down" as const) : ("up" as const),
      battPct: c.battPct,
      ...(c.docked ? { docked: true } : {}),
      ...(c.charging ? { charging: true } : {}),
      ...(c.lifted ? { lifted: true } : {}),
      ...(c.lowVolt ? { lowVolt: true } : {}),
      ...(c.asleep ? { asleep: true } : {}),
    }));
  }

  return {
    link,
    event,
    dial: dialed,
    accel: (slotNo: number, seq: number) => void counted(slotNo, seq), // A 줄: 빠진 사건 셈에만 든다
    battery,
    frame,
    tick,
    cubes: cubesList,
    seated: (slot: number) => (slots.get(slot)?.seated ? slots.get(slot)!.id : null),
    stats: () =>
      [...stat.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([slot, v]) => ({ slot, events: v.events, missed: v.missed })),
  };
}
