import type { Conn } from "@cubespace/protocol/pipe";
import {
  PAD_CHECK,
  type Cube,
  type CubeRunState,
  type PadCube,
  type PadToCore,
  type WindowCommand,
} from "@cubespace/protocol";
import { battLevel } from "./api";
import { turn } from "./picker";
import type { Store } from "./store";

// 패드 프로그램 연결. 패드가 알려 준 큐브를 등록된 큐브(mac4)에 반영한다.
// 패드에서 빼면(xy: null) 기다리지 않고 묶인 창을 rules.lift대로 내린다. 살짝 뜨면(lifted) 자리와 배치는 그대로 두고 상태만 바꾼다.
// 미정: 끊김 보류 같은 나머지 상태 기계와 LED 명령은 아직 없다.
export function createPadLink(store: Store, side: { command(hwnd: string, cmd: WindowCommand): void }) {
  const known = new Map<string, PadCube>();
  // 살짝 뜬 큐브(mac4)의 앞 상태. 다시 닿거나 사라지거나 패드가 끊기면 돌려준다
  const held = new Map<string, CubeRunState>();
  let padConn: Conn | null = null;

  // 살짝 뜬 동안 고르기로 창을 묶었으면 run으로(bindWindow 규칙), 풀었으면 unbind가 둔 idle을 그대로 둔다
  function restore(c: Cube) {
    const back = held.get(c.mac4);
    if (back === undefined) return;
    held.delete(c.mac4);
    if (c.state === "lifted") c.state = back === "idle" && c.window ? "run" : back;
  }

  // 등록된 큐브에 패드 상태를 옮긴다. 패드가 모르는 큐브는 끊김. gone = 이번에 자리가 값 → null로 바뀐 큐브
  function reflect(gone: string[] = []) {
    const lift = store.get().settings.rules.lift;
    const lower: string[] = [];
    store.change((s) => {
      for (const c of s.cubes) {
        const p = known.get(c.mac4);
        c.link = p?.link ?? "down";
        if (c.link === "down") c.downReason = "link";
        else delete c.downReason;
        // 패드가 모르는 동안(무선 끊김)은 배터리 · 도크 · 충전의 마지막 값을 둔다
        if (p) {
          c.battPct = p.battPct;
          c.battLevel = battLevel(p.battPct);
          c.docked = p.docked ?? false;
          c.charging = p.charging ?? false;
        }
        // 살짝 뜸: 자리는 앞 값을 지킨다(패드 밖이던 큐브는 밖에 남는다). 패드 위 큐브만 상태를 바꾼다
        if (p?.lifted && p.xy) {
          if (c.xy && !held.has(c.mac4)) {
            held.set(c.mac4, c.state);
            c.state = "lifted";
          }
          continue;
        }
        const wasOff = c.xy === null;
        c.xy = p?.xy ?? null;
        restore(c);
        // AI 모드 큐브가 기억하는 창은 놓거나 빼도 건드리지 않는다
        const w = c.mode === "window" ? s.windows.find((x) => x.id === c.window) : undefined;
        if (!w) continue;
        // 패드 밖이던 큐브를 다시 놓으면 묶인 창이 배치에 돌아온다(applyLayout이 올린다)
        if (wasOff && c.xy && (w.status === "minimized" || w.status === "noResponse")) w.status = "linked";
        // 패드에서 사라지면 묶인 창을 바로 내린다. 이미 최소화된 창에는 최소화를 보내지 않는다
        if (!wasOff && gone.includes(c.mac4) && !(lift === "min" && w.status === "minimized")) {
          if (lift === "min") w.status = "minimized";
          lower.push(w.id);
        }
      }
      // 고르던 큐브를 뺐거나 무선이 끊기면 아무것도 바꾸지 않고 목록을 닫는다. 살짝 뜬 동안은 남긴다
      const pc = s.picker && s.cubes.find((c) => c.slot === s.picker!.slot);
      if (pc && (pc.link === "down" || !pc.xy)) s.picker = null;
    });
    for (const hwnd of lower) side.command(hwnd, lift === "min" ? "minOnly" : "close");
  }

  function update(id: string, patch: Partial<PadCube>) {
    const p = known.get(id) ?? { id, xy: null, link: "up", battPct: null };
    const next = { ...p, ...patch };
    known.set(id, next);
    reflect(p.xy && !next.xy ? [id] : []);
  }

  // 장치 추가 중이면 확인점 안의 켜진 미등록 큐브 하나를 가장 앞 빈 슬롯에 등록한다. 이름은 슬롯 알파벳(0 = A … 5 = F)
  function tryPair() {
    const s0 = store.get();
    const pr = s0.pairing;
    if (!pr || pr.done.length >= pr.total) return;
    const slot = ([0, 1, 2, 3, 4, 5] as const).find((i) => !s0.cubes.some((c) => c.slot === i));
    const [cx, cy] = PAD_CHECK.xy;
    const p = [...known.values()].find(
      (x) =>
        x.link === "up" &&
        x.xy &&
        Math.hypot(x.xy[0] - cx, x.xy[1] - cy) <= PAD_CHECK.r &&
        !s0.cubes.some((c) => c.mac4 === x.id),
    );
    if (slot === undefined || !p) return;
    store.change((s) => {
      s.cubes.push({
        slot,
        name: "ABCDEF"[slot]!,
        mac4: p.id,
        link: "up",
        battPct: p.battPct,
        battLevel: battLevel(p.battPct),
        state: "idle",
        mode: "window",
        xy: p.xy,
        window: null,
        icon: "heart",
        docked: false,
        charging: false,
        settings: [],
        current: 0,
      });
      s.cubes.sort((a, b) => a.slot - b.slot);
      s.pairing!.done.push(slot);
    });
  }

  // 큐브 찾기: 그 큐브의 윗면을 깜빡이게 한다. 패드가 붙어 있지 않으면 false
  function find(mac4: string): boolean {
    if (!padConn) return false;
    padConn.send("find", { cubeId: mac4 });
    return true;
  }

  function attach(conn: Conn) {
    padConn = conn;
    conn.onMessage((raw) => {
      const e = raw as PadToCore;
      switch (e.type) {
        case "hello":
          store.change((s) => {
            s.pad = { ...s.pad, session: "up", fw: e.payload.fw };
            s.notices = s.notices.filter((n) => n.code !== "padLost");
          });
          break;
        case "sync": {
          const before = [...known.values()].filter((p) => p.xy).map((p) => p.id);
          known.clear();
          for (const p of e.payload.cubes) known.set(p.id, p);
          reflect(before.filter((id) => !known.get(id)?.xy));
          tryPair();
          break;
        }
        case "cube":
          update(e.payload.id, { xy: e.payload.xy, link: "up", lifted: e.payload.lifted ?? false });
          tryPair();
          break;
        case "diag":
          update(e.payload.id, {
            battPct: e.payload.battPct,
            docked: e.payload.docked ?? false,
            charging: e.payload.charging ?? false,
          });
          break;
        case "turn":
          store.change((s) => turn(s, e.payload.id, e.payload.dir, Date.now()));
          break;
      }
    });
    conn.onClose(() => {
      if (padConn === conn) padConn = null;
      known.clear();
      store.change((s) => {
        s.pad.session = "lost";
        s.pairing = null; // 장치 추가는 멈춘다(등록한 큐브는 남는다)
        s.picker = null; // 고르기는 아무것도 바꾸지 않고 닫는다
        // 살짝 뜬 큐브는 상태만 돌린다. 자리는 끊김 처리대로 그대로 둔다
        for (const c of s.cubes) restore(c);
        if (!s.notices.some((n) => n.code === "padLost")) s.notices.push({ code: "padLost" });
      });
    });
  }

  return { attach, cubes: () => [...known.values()], tryPair, find };
}
