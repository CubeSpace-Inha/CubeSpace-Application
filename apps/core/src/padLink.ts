import type { Conn } from "@cubespace/protocol/pipe";
import {
  PAD_CHECK,
  type CubeRunState,
  type PadCube,
  type PadToCore,
  type WindowCommand,
  type Xy,
} from "@cubespace/protocol";
import { battLevel } from "./api";
import { turn } from "./picker";
import type { Store } from "./store";

// 패드 프로그램 연결. 패드가 알려 준 큐브를 등록된 큐브(mac4)에 반영한다.
// 들기는 rules.backSec 동안 유예한다: 자리는 그대로 두고 들림으로만 보이다가, 지나면 패드 밖으로 하고 묶인 창을 내린다.
// 미정: 끊김 보류 같은 나머지 상태 기계와 LED 명령은 아직 없다.
export function createPadLink(store: Store, side: { command(hwnd: string, cmd: WindowCommand): void }) {
  const known = new Map<string, PadCube>();
  // 들기 유예 중인 큐브(mac4): 든 때의 자리 · 상태와 그 타이머
  type Grace = { xy: Xy; state: CubeRunState; timer: ReturnType<typeof setTimeout> };
  const grace = new Map<string, Grace>();

  // 등록된 큐브에 패드 상태를 옮긴다. 패드가 모르는 큐브는 끊김. lifted = 이번에 자리가 값 → null로 바뀐 큐브
  function reflect(lifted: string[] = []) {
    const s0 = store.get();
    const back = new Map<string, CubeRunState>(); // 유예 안에 다시 놓인 큐브의 돌려줄 상태
    for (const c of s0.cubes) {
      const id = c.mac4;
      const g = grace.get(id);
      if (g && known.get(id)?.xy) {
        clearTimeout(g.timer);
        grace.delete(id);
        back.set(id, g.state);
      } else if (!g && c.xy && lifted.includes(id)) {
        const timer = setTimeout(() => expire(id, timer), s0.settings.rules.backSec * 1000);
        grace.set(id, { xy: c.xy, state: c.state, timer });
      }
    }
    store.change((s) => {
      for (const c of s.cubes) {
        const p = known.get(c.mac4);
        c.link = p?.link ?? "down";
        if (c.link === "down") c.downReason = "link";
        else delete c.downReason;
        if (p) {
          c.battPct = p.battPct;
          c.battLevel = battLevel(p.battPct);
        }
        const wasOff = c.xy === null;
        const g = grace.get(c.mac4);
        // 유예 중에는 패드가 null이라 해도 자리를 남긴다(배치가 바로 바뀌지 않게)
        if (g) {
          c.xy = g.xy;
          c.state = "lifted";
        } else {
          c.xy = p?.xy ?? null;
          c.state = back.get(c.mac4) ?? c.state;
        }
        // 패드 밖이던 큐브를 다시 놓으면 묶인 창이 배치에 돌아온다(applyLayout이 올린다)
        const w = wasOff && c.xy ? s.windows.find((x) => x.id === c.window) : undefined;
        if (w && (w.status === "minimized" || w.status === "noResponse")) w.status = "linked";
      }
      // 고르던 큐브를 들었거나 무선이 끊기면 아무것도 바꾸지 않고 목록을 닫는다
      const pc = s.picker && s.cubes.find((c) => c.slot === s.picker!.slot);
      if (pc && (pc.link === "down" || !pc.xy || pc.state === "lifted")) s.picker = null;
    });
  }

  // 유예가 지나면 패드 밖으로 하고 묶인 창을 rules.lift대로 내린다. 이미 최소화된 창에는 최소화를 보내지 않는다
  function expire(id: string, timer: Grace["timer"]) {
    const g = grace.get(id);
    if (g?.timer !== timer) return;
    grace.delete(id);
    const lift = store.get().settings.rules.lift;
    let hwnd = null as string | null;
    store.change((s) => {
      const c = s.cubes.find((x) => x.mac4 === id);
      if (!c) return;
      c.xy = null;
      c.state = g.state;
      const w = s.windows.find((x) => x.id === c.window);
      if (!w || (lift === "min" && w.status === "minimized")) return;
      if (lift === "min") w.status = "minimized";
      hwnd = w.id;
    });
    if (hwnd) side.command(hwnd, lift === "min" ? "minOnly" : "close");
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

  function attach(conn: Conn) {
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
          update(e.payload.id, { xy: e.payload.xy, link: "up" });
          tryPair();
          break;
        case "diag":
          update(e.payload.id, { battPct: e.payload.battPct });
          break;
        case "turn":
          store.change((s) => turn(s, e.payload.id, e.payload.dir, Date.now()));
          break;
      }
    });
    conn.onClose(() => {
      known.clear();
      // 들기 유예를 모두 거두고 상태를 돌린다. 자리는 끊김 처리대로 그대로 둔다
      const back = new Map([...grace].map(([id, g]) => [id, g.state]));
      for (const g of grace.values()) clearTimeout(g.timer);
      grace.clear();
      store.change((s) => {
        s.pad.session = "lost";
        s.pairing = null; // 장치 추가는 멈춘다(등록한 큐브는 남는다)
        s.picker = null; // 고르기는 아무것도 바꾸지 않고 닫는다
        for (const c of s.cubes) c.state = back.get(c.mac4) ?? c.state;
        if (!s.notices.some((n) => n.code === "padLost")) s.notices.push({ code: "padLost" });
      });
    });
  }

  return { attach, cubes: () => [...known.values()], tryPair };
}
