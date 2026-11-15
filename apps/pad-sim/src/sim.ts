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

export async function startSim(padPath: string, log: (m: string) => void = () => {}) {
  const cubes = new Map(SIM_CUBES.map((c) => [c.id, { ...c }]));
  const cores = new Set<Conn>();
  const toCore = (type: string, payload: unknown) => cores.forEach((c) => c.send(type, payload));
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
    button(id: string, press: "short" | "long") {
      get(id);
      toCore("button", { id, press });
    },
    // 끊김은 따로 보내는 메시지가 없어 전체 상태(sync)로 알린다
    link(id: string, link: "up" | "down") {
      get(id).link = link;
      sync();
    },
    state: () => [...cubes.values()],
  };

  const pad: Server = await listen(padPath, (c) => {
    cores.add(c);
    c.onClose(() => cores.delete(c));
    // LED 등 core의 요청은 받았다고만 답한다
    c.onMessage((e) => {
      log(`core → ${e.type} ${JSON.stringify(e.payload)}`);
      if (e.id) c.reply(e.id, { ok: true, value: null });
    });
    c.send("hello", { role: "pad", padId: "sim", fw: "sim" });
    c.send("sync", { cubes: ops.state() });
    log("core 연결됨");
  });

  return {
    ops,
    close() {
      cores.forEach((c) => c.close());
      pad.close();
    },
  };
}

export type Ops = Awaited<ReturnType<typeof startSim>>["ops"];
