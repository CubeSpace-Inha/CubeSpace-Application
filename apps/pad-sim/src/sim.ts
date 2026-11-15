import type { Server } from "node:net";
import { listen, type Conn } from "@cubespace/protocol/pipe";
import type { PadCube, Xy } from "@cubespace/protocol";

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

export async function startSim(padPath: string, log: (m: string) => void = () => {}) {
  const cubes = new Map(SIM_CUBES.map((c) => [c.id, { ...c }]));
  const pad = pipeServer(padPath, (c) => {
    // LED 등 core의 요청은 받았다고만 답한다
    c.onMessage((e) => {
      log(`core → ${e.type} ${JSON.stringify(e.payload)}`);
      if (e.id) c.reply(e.id, { ok: true, value: null });
    });
    c.onClose(() => log("core 끊김"));
    c.send("hello", { role: "pad", padId: "sim", fw: "sim" });
    c.send("sync", { cubes: ops.state() });
    log("core 연결됨");
  });
  const toCore = (type: string, payload: unknown) => pad.conns.forEach((c) => c.send(type, payload));
  const sync = () => toCore("sync", { cubes: [...cubes.values()] });

  function get(id: string) {
    const c = cubes.get(id);
    if (!c) throw new Error(`없는 큐브: ${id}`);
    return c;
  }

  // 조작 하나. 틀리면 던진다
  const ops = {
    cube(id: string, xy: Xy | null) {
      get(id).xy = xy;
      toCore("cube", { id, xy });
    },
    turn(id: string, dir: "cw" | "ccw") {
      get(id);
      toCore("turn", { id, dir });
    },
    // 끊김은 따로 보내는 메시지가 없어 전체 상태(sync)로 알린다
    link(id: string, link: "up" | "down") {
      get(id).link = link;
      sync();
    },
    battery(id: string, pct: number) {
      get(id).battPct = pct;
      toCore("diag", { id, rssi: null, battPct: pct });
    },
    // 패드 끊김 시연: 끄면 core가 다시 붙지 못하고, 켜면 hello · sync부터 다시 보낸다
    padOff: () => pad.off(),
    padOn: () => pad.on(),
    padIsOn: () => pad.isOn(),
    coreConnected: () => pad.conns.size > 0,
    state: () => [...cubes.values()],
  };

  await pad.on();
  return { ops, close: () => pad.off() };
}

export type Ops = Awaited<ReturnType<typeof startSim>>["ops"];
