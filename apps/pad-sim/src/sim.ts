import type { Server } from "node:net";
import { listen, type Conn } from "@cubespace/protocol/pipe";
import { LIFT_HOLD_SEC, type DialLevel, type PadCube, type Xy } from "@cubespace/protocol";

// 가상 패드. pad pipe로 core에 실물 패드와 같은 메시지를 보내고,
// ops로 받은 조작으로 가상 큐브를 움직인다.

export const SIM_CUBES: PadCube[] = [
  { id: "A2:F0", xy: null, link: "up", battPct: 82 },
  { id: "A2:F1", xy: null, link: "up", battPct: 64 },
  { id: "A2:F2", xy: null, link: "up", battPct: 27 },
  { id: "A2:F3", xy: null, link: "up", battPct: 95 },
  { id: "A2:F4", xy: null, link: "up", battPct: 51 },
  { id: "A2:F5", xy: null, link: "up", battPct: 73 },
];

// 켜고 끌 수 있는 pipe 서버(가상 패드 · 가짜 창이 같이 쓴다). 끄면 붙은 연결을 끊고 서버를 닫는다.
// 닫으면 유닉스 소켓 파일도 지워져, 다시 켤 때까지 connect가 기다리지 않고 바로 실패한다
export function pipeServer(path: string, onConn: (c: Conn) => void) {
  const conns = new Set<Conn>();
  let server: Promise<Server> | null = null;
  return {
    conns,
    isOn: () => server !== null,
    async on() {
      if (!server) {
        const s = listen(path, (c) => {
          conns.add(c);
          c.onClose(() => conns.delete(c));
          onConn(c);
        });
        server = s;
        // 열지 못하면(Windows에서 이미 누가 연 pipe 등) 꺼진 채로 둔다. 실패는 아래 await가 던진다
        s.catch(() => {
          if (server === s) server = null;
        });
      }
      await server;
    },
    off() {
      const s = server;
      server = null;
      for (const c of conns) c.close();
      conns.clear();
      void s?.then(
        (x) => x.close(),
        () => {},
      );
    },
  };
}

// holdMs: 살짝 든 큐브가 사라진 것으로 치는 시간(시험에서 줄인다). onFind: core가 큐브 찾기를 보냈을 때
export async function startSim(
  padPath: string,
  log: (m: string) => void = () => {},
  opts: { onFind?: (id: string) => void; holdMs?: number } = {},
) {
  const holdMs = opts.holdMs ?? LIFT_HOLD_SEC * 1000;
  // docked · charging · lifted는 처음부터 값을 둬서 sync · diag에 늘 실린다(살짝 든 큐브가 sync에서 내려앉지 않게)
  const cubes = new Map(SIM_CUBES.map((c) => [c.id, { ...c, docked: false, charging: false, lifted: false }]));
  let dockPowerOn = true;
  const liftTimers = new Map<string, NodeJS.Timeout>();
  // 살짝 든 상태를 푼다(타이머도 지운다)
  const clearLift = (id: string) => {
    clearTimeout(liftTimers.get(id));
    liftTimers.delete(id);
    get(id).lifted = false;
  };
  const pad = pipeServer(padPath, (c) => {
    // LED 등 core의 요청은 받았다고만 답한다
    c.onMessage((e) => {
      log(`core → ${e.type} ${JSON.stringify(e.payload)}`);
      if (e.type === "find") opts.onFind?.((e.payload as { cubeId: string }).cubeId);
      if (e.id) c.reply(e.id, { ok: true, value: null });
    });
    c.onClose(() => log("core 끊김"));
    c.send("hello", { role: "pad", padId: "sim", fw: "sim" });
    c.send("sync", { cubes: ops.state() });
    log("core 연결됨");
  });
  const toCore = (type: string, payload: unknown) => pad.conns.forEach((c) => c.send(type, payload));
  const sync = () => toCore("sync", { cubes: [...cubes.values()] });

  // 그 큐브의 지금 배터리 · 도크 · 충전을 알린다
  const diag = (id: string) => {
    const c = get(id);
    toCore("diag", { id, rssi: null, battPct: c.battPct, docked: c.docked, charging: c.charging });
  };

  function get(id: string) {
    const c = cubes.get(id);
    if (!c) throw new Error(`없는 큐브: ${id}`);
    return c;
  }

  // 조작 하나. 틀리면 던진다
  const ops = {
    cube(id: string, xy: Xy | null) {
      const c = get(id);
      clearLift(id);
      c.xy = xy;
      toCore("cube", { id, xy });
      // 패드에 놓으면 도크에서 빠진다
      if (xy && c.docked) {
        c.docked = false;
        c.charging = false;
        diag(id);
      }
    },
    // 살짝 들기: 자리는 두고 lifted만 알린다. holdMs 안에 다시 놓지 않으면 사라짐을 보낸다
    lift(id: string) {
      const c = get(id);
      if (!c.xy) throw new Error(`패드 위에 없는 큐브: ${id}`);
      clearLift(id);
      c.lifted = true;
      toCore("cube", { id, xy: c.xy, lifted: true });
      liftTimers.set(
        id,
        setTimeout(() => {
          liftTimers.delete(id);
          c.xy = null;
          c.lifted = false;
          toCore("cube", { id, xy: null });
        }, holdMs),
      );
    },
    dock(id: string, on: boolean) {
      const c = get(id);
      clearLift(id);
      if (on) {
        c.xy = null;
        // core는 cube를 받으면 연결됨으로 본다. 끊긴 큐브는 sync로 끊긴 채 알린다
        if (c.link === "up") toCore("cube", { id, xy: null });
        else sync();
      }
      c.docked = on;
      c.charging = on && dockPowerOn;
      diag(id);
    },
    dockPower(on: boolean) {
      dockPowerOn = on;
      for (const c of cubes.values()) {
        if (!c.docked) continue;
        c.charging = on;
        diag(c.id);
      }
    },
    dockPowerIsOn: () => dockPowerOn,
    // 실물 큐브처럼 단계가 바뀔 때 한 번 보낸다. 넘기기는 core가 한다
    dial(id: string, level: DialLevel) {
      get(id);
      toCore("dial", { id, level });
    },
    // 끊김은 따로 보내는 메시지가 없어 전체 상태(sync)로 알린다
    link(id: string, link: "up" | "down") {
      get(id).link = link;
      clearLift(id);
      sync();
    },
    battery(id: string, pct: number) {
      get(id).battPct = pct;
      diag(id);
    },
    // 패드 끊김 시연: 끄면 core가 다시 붙지 못하고, 켜면 hello · sync부터 다시 보낸다
    padOff() {
      for (const id of [...liftTimers.keys()]) clearLift(id);
      pad.off();
    },
    padOn: () => pad.on(),
    padIsOn: () => pad.isOn(),
    coreConnected: () => pad.conns.size > 0,
    state: () => [...cubes.values()],
  };

  await pad.on();
  return { ops, close: () => ops.padOff() };
}

export type Ops = Awaited<ReturnType<typeof startSim>>["ops"];
