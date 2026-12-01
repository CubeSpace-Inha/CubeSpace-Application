// 빛점과 큐브 BLE 사건을 짝지어 "이 빛이 어느 큐브인가"를 정한다(명세 6.2·6.3·6.6·6.7). 순수 함수만 둔다.
// 시간은 전부 인자로 받고, 프레임 ms와 nowMs는 같은 시계여야 한다(tracker.hold도 같은 가정).
import type { PadCube } from "../../../packages/protocol/src/pad";
import { cubeId, out } from "./lines";
import type { createTracker } from "./tracker";

export type Out =
  | { to: "pad"; line: string }
  | { to: "core"; type: "cube"; payload: { id: string; xy: [number, number] | null; lifted?: true } }
  | { to: "core"; type: "turn"; payload: { id: string; dir: "cw" | "ccw" } }
  | { to: "core"; type: "tap"; payload: { id: string } }
  | { to: "core"; type: "sync" }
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
const PAIR_SETTLE_MS = 300;
const IDENT_OFF_MS = 200;
const IDENT_WATCH_MS = 600;
const HOLD_MS = 900; // 어두워진 동안 빛이 사라짐으로 세어지지 않게 감시 시간보다 길게
const MOVE_MM = 2;
const MERGE_MM = 60; // 붙은 두 큐브(35 mm)가 한 빛으로 합쳐졌다고 볼 거리

type Xy = [number, number];
type SpotView = { key: number; xy: Xy; seen: boolean };
type Cube = {
  id: string;
  slot: number | null;
  spotKey: number | null; // 이 큐브의 빛. 연결이 끊겨도 빛이 보이는 한 유지(6.7)
  sentXy: Xy | null; // core가 아는 자리
  battPct: number | null;
  docked: boolean;
  charging: boolean;
  lifted: boolean;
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
};
type Orphan = { since: number; needIdent: boolean };
type Ident = {
  slot: number;
  start: number;
  end: number;
  dark: Set<number>;
  born: Set<number>;
};

const dist = (a: Xy, b: Xy) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function createIdentity(tracker: ReturnType<typeof import("./tracker").createTracker>) {
  const cubes = new Map<string, Cube>();
  const slots = new Map<number, Slot>();
  const stat = new Map<number, { events: number; missed: number; lastSeq: number | null }>();
  const owners = new Map<number, string>(); // 빛 key → 큐브 id
  const orphans = new Map<number, Orphan>();
  let spots = new Map<number, SpotView>();
  let ident: Ident | null = null;
  let lastArrival = -Infinity; // 마지막 placed나 새 빛
  let now = 0;

  const cubeOf = (slot: number) => cubes.get(slots.get(slot)!.id)!;
  const cubeMsg = (c: Cube, xy: Xy | null, lifted = false): Out => ({
    to: "core",
    type: "cube",
    payload: { id: c.id, xy, ...(lifted ? { lifted: true as const } : {}) },
  });
  const diag = (c: Cube, flags: { docked?: true; charging?: true; lowVolt?: true; asleep?: true }): Out => ({
    to: "core",
    type: "diag",
    payload: { id: c.id, rssi: null, battPct: c.battPct, ...flags },
  });
  const arrive = () => {
    lastArrival = now;
    for (const s of slots.values()) s.parked = false;
  };
  const waiters = () =>
    [...slots.entries()].filter(([, s]) => s.pressed && !s.seated).sort((a, b) => a[0] - b[0]);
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
    c.lifted = false;
    s.seated = true;
    s.merged = false;
    s.needIdent = false;
    c.sentXy = spots.get(key)!.xy;
    o.push({ to: "pad", line: out.ack(slotNo) }, cubeMsg(c, c.sentXy));
  }

  function startIdent(slotNo: number, o: Out[]) {
    ident = { slot: slotNo, start: now, end: now + IDENT_WATCH_MS, dark: new Set(), born: new Set() };
    for (const key of spots.keys()) if (isFree(key)) tracker.hold(key, HOLD_MS, now);
    o.push({ to: "pad", line: out.ident(slotNo, IDENT_OFF_MS) });
  }

  function finishIdent(o: Out[]) {
    const id = ident!;
    ident = null;
    const s = slots.get(id.slot);
    if (!s || !s.pressed || s.seated) return;
    const cands = [...new Set([...id.dark, ...id.born])].filter((k) => spots.has(k) && isFree(k));
    if (cands.length === 1) seat(id.slot, cands[0]!, o);
    // 후보가 없거나 여럿이면 잘못 짝짓지 않고 쉰다. 식별 중 새 사건이 있었으면 곧 다시 해 본다
    else if (lastArrival <= id.start) s.parked = true;
  }

  function resolve(o: Out[]) {
    if (ident) {
      if (now >= ident.end) finishIdent(o);
      return;
    }
    const W = waiters();
    const O = [...orphans.entries()];
    if (W.length > 1) for (const [, s] of W) s.needIdent = true;
    if (O.length > 1) for (const [, r] of O) r.needIdent = true;

    if (W.length === 0)
      for (const [key, r] of O)
        if (now - r.since > PAIR_WINDOW_MS) {
          tracker.absorb(key);
          orphans.delete(key);
          spots.delete(key);
        }

    // 빛을 잃고 1.5 s 안에 새 빛이 없으면 자리를 비운다
    for (const [, s] of W) {
      const c = cubes.get(s.id)!;
      if (!s.merged && c.spotKey === null && c.sentXy !== null && now - s.since >= PAIR_WINDOW_MS) nullCube(c, o);
    }

    if (now - lastArrival < PAIR_SETTLE_MS) return;
    const O2 = [...orphans.entries()];
    if (W.length === 1 && O2.length === 1) {
      const [slotNo, s] = W[0]!;
      const [key, r] = O2[0]!;
      const c = cubes.get(s.id)!;
      if (!s.needIdent && !r.needIdent && !s.merged && c.spotKey === null && Math.abs(s.since - r.since) <= PAIR_WINDOW_MS) {
        seat(slotNo, key, o);
        return;
      }
    }
    for (const [slotNo, s] of W) {
      if (s.parked) continue;
      const c = cubes.get(s.id)!;
      const hasFree = [...spots.keys()].some(isFree);
      // 빛이 아직 안 보이면 1.5 s 기다린 뒤에만 식별한다(꺼 둔 빛은 배경이라 안 보일 수 있음)
      if (hasFree || c.spotKey !== null || now - s.since >= PAIR_WINDOW_MS) {
        startIdent(slotNo, o);
        return;
      }
    }
  }

  function link(slotNo: number, mac: string | null, nowMs: number): Out[] {
    now = nowMs;
    const o: Out[] = [];
    const old = slots.get(slotNo);
    if (old) {
      cubes.get(old.id)!.slot = null;
      slots.delete(slotNo);
    }
    if (mac) {
      const id = cubeId(mac);
      let c = cubes.get(id);
      if (!c)
        cubes.set(
          id,
          (c = { id, slot: null, spotKey: null, sentXy: null, battPct: null, docked: false, charging: false, lifted: false, lowVolt: false, asleep: false }),
        );
      if (c.slot !== null) slots.delete(c.slot);
      c.slot = slotNo;
      c.docked = c.charging = c.lowVolt = c.asleep = false;
      slots.set(slotNo, { id, pressed: false, seated: false, since: now, needIdent: false, parked: false, merged: false });
      const st = stat.get(slotNo) ?? { events: 0, missed: 0, lastSeq: null };
      st.lastSeq = null;
      stat.set(slotNo, st);
    }
    o.push({ to: "core", type: "sync" });
    resolve(o);
    return o;
  }

  function event(slotNo: number, seq: number, ev: string, nowMs: number): Out[] {
    now = nowMs;
    const o: Out[] = [];
    const st = stat.get(slotNo) ?? { events: 0, missed: 0, lastSeq: null };
    stat.set(slotNo, st);
    st.events++;
    if (st.lastSeq !== null && seq > st.lastSeq + 1) st.missed += seq - st.lastSeq - 1;
    st.lastSeq = seq;

    const s = slots.get(slotNo);
    if (s) {
      const c = cubes.get(s.id)!;
      switch (ev) {
        case "placed":
          arrive();
          s.pressed = true;
          if (s.seated && c.lifted) {
            c.lifted = false;
            o.push(cubeMsg(c, c.sentXy));
          } else if (!s.seated) {
            s.since = now;
            s.parked = false;
          }
          break;
        case "removed":
          s.pressed = false;
          s.parked = false;
          if (!s.seated) {
            // 기다리던 큐브가 떼졌다: 빛이 없으니 밖으로 뺀 것
            if (c.sentXy !== null) {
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
        case "tap2":
          if (s.seated) o.push({ to: "core", type: "tap", payload: { id: c.id } });
          break;
        case "turn_r":
        case "turn_l":
          if (s.seated) o.push({ to: "core", type: "turn", payload: { id: c.id, dir: ev === "turn_r" ? "cw" : "ccw" } });
          break;
        case "dock":
          // 큐브는 잠들어 충전 끝을 모르므로 도크 위 = 충전 중
          c.docked = c.charging = true;
          o.push(diag(c, { docked: true, charging: true }));
          break;
        case "lowbatt":
          c.lowVolt = true;
          o.push(diag(c, { lowVolt: true }));
          break;
        case "sleep":
          c.asleep = true;
          o.push(diag(c, { asleep: true }));
          break;
      }
    }
    resolve(o);
    return o;
  }

  function battery(slotNo: number, mv: number): Out[] {
    const s = slots.get(slotNo);
    if (!s) return [];
    const c = cubes.get(s.id)!;
    c.battPct = Math.round(Math.min(100, Math.max(0, ((mv - 3600) / 600) * 100)));
    return [diag(c, {})];
  }

  function frame(ms: number, mv: number[]): Out[] {
    now = ms;
    const o: Out[] = [];
    const r = tracker.frame(ms, mv);
    spots = new Map(r.spots.map((sp) => [sp.key, { key: sp.key, xy: sp.xy, seen: sp.seen }]));

    for (const sp of r.born) {
      orphans.set(sp.key, { since: ms, needIdent: false });
      ident?.born.add(sp.key);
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
      if (!s || !s.seated) nullCube(c, o);
      else if (!s.pressed) {
        o.push({ to: "pad", line: out.unlink(c.slot!) });
        s.seated = false;
        nullCube(c, o);
      } else {
        s.seated = false;
        s.since = ms;
        s.parked = false;
        // 다른 큐브 빛 곁에서 사라졌으면 한 빛으로 합쳐진 것: 둘 다 자리를 잠시 비우고 떨어지면 식별
        const near = [...spots.values()].find((x) => {
          const oc = owners.get(x.key);
          return oc && cubes.get(oc)!.slot !== null && slots.get(cubes.get(oc)!.slot!)!.seated && dist(x.xy, sp.xy) <= MERGE_MM;
        });
        if (near) {
          s.merged = true;
          const sc = cubes.get(owners.get(near.key)!)!;
          const ss = slots.get(sc.slot!)!;
          ss.seated = false;
          ss.merged = true;
          ss.since = ms;
          ss.parked = false;
          owners.delete(near.key);
          sc.spotKey = null;
          orphans.set(near.key, { since: ms, needIdent: true });
        }
      }
    }

    for (const sp of spots.values()) {
      if (ident && !sp.seen && isFree(sp.key)) ident.dark.add(sp.key);
      const owner = owners.get(sp.key);
      if (!owner || !sp.seen) continue;
      const c = cubes.get(owner)!;
      const s = c.slot === null ? undefined : slots.get(c.slot);
      if (s?.seated && !s.pressed && !c.lifted) {
        c.lifted = true;
        c.sentXy = sp.xy;
        o.push(cubeMsg(c, sp.xy, true));
      } else if (c.sentXy === null || dist(c.sentXy, sp.xy) > MOVE_MM) {
        c.sentXy = sp.xy;
        o.push(cubeMsg(c, sp.xy, c.lifted));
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
    battery,
    frame,
    tick,
    cubes: cubesList,
    seated: (slot: number) => (slots.get(slot)?.seated ? slots.get(slot)!.id : null),
    stats: () => [...stat.entries()].sort((a, b) => a[0] - b[0]).map(([slot, v]) => ({ slot, events: v.events, missed: v.missed })),
  };
}
