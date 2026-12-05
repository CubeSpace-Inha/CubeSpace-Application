import type { Server } from "node:net";
import { createPics } from "./pics";
import { listen, type Conn } from "@cubespace/protocol/pipe";
import { LIFT_HOLD_SEC, type LedPic, type DialLevel, type PadCube, type Xy } from "@cubespace/protocol";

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

// holdMs: 살짝 든 큐브가 사라진 것으로 치는 시간, repeatMs: 0이 아닌 다이얼 단계를 다시 보내는 간격,
// zeroAgainMs: 0으로 세운 뒤 0을 한 번 더 보내기까지(실물 큐브. 시험에서 줄인다). onFind: core가 큐브 찾기를 보냈을 때, onChange: 그림 상태가 바뀐 바로 그때
export async function startSim(
  padPath: string,
  log: (m: string) => void = () => {},
  opts: {
    onFind?: (id: string) => void;
    onChange?: () => void;
    holdMs?: number;
    repeatMs?: number;
    zeroAgainMs?: number;
  } = {},
) {
  const holdMs = opts.holdMs ?? LIFT_HOLD_SEC * 1000;
  const repeatMs = opts.repeatMs ?? 1000;
  const zeroAgainMs = opts.zeroAgainMs ?? 300;
  // docked · charging · lifted · lowVolt · asleep은 처음부터 값을 둬서 sync · diag에 늘 실린다(살짝 든 큐브가 sync에서 내려앉지 않게)
  const cubes = new Map(
    SIM_CUBES.map((c) => [
      c.id,
      { ...c, docked: false, charging: false, lifted: false, lowVolt: false, asleep: false },
    ]),
  );
  let dockPowerOn = true;
  // 큐브마다 다이얼 단계와 다시 보내기 타이머
  const levels = new Map<string, DialLevel>();
  const dialTimers = new Map<string, NodeJS.Timeout>();
  const stopDial = (id: string) => {
    clearTimeout(dialTimers.get(id));
    dialTimers.delete(id);
  };
  // 실물 큐브처럼 단계가 바뀔 때 보내고, 0이 아니면 1 s마다 같은 단계를, 0이면 0.3 s 뒤 0을 한 번 더 보낸다
  function sendDial(id: string, level: DialLevel) {
    stopDial(id);
    levels.set(id, level);
    toCore("dial", { id, level });
    const again = () => toCore("dial", { id, level });
    dialTimers.set(
      id,
      level
        ? setInterval(again, repeatMs)
        : setTimeout(() => {
            dialTimers.delete(id);
            again();
          }, zeroAgainMs),
    );
  }
  // 돌려 둔 채 들거나 빼면 removed(살짝 뜸 · 빼기) 다음에 0을 보낸다
  const dropDial = (id: string) => {
    if (levels.get(id)) sendDial(id, 0);
  };
  // 놓은 방향이 0이다
  const resetDial = (id: string) => {
    stopDial(id);
    levels.delete(id);
  };
  const liftTimers = new Map<string, NodeJS.Timeout>();
  // 살짝 든 상태를 푼다(타이머도 지운다)
  const clearLift = (id: string) => {
    clearTimeout(liftTimers.get(id));
    liftTimers.delete(id);
    get(id).lifted = false;
  };
  const pics = createPics();
  const pad = pipeServer(padPath, (c) => {
    // 그림 · LED 등 core의 요청은 받았다고만 답한다
    c.onMessage((e) => {
      log(`core → ${e.type} ${JSON.stringify(e.payload)}`);
      if (e.type === "find") opts.onFind?.((e.payload as { cubeId: string }).cubeId);
      // 실물은 LED 명령마다 지금 그림(장면 0)을 지운다
      if (e.type === "led" && pics.clearLive((e.payload as { cubeId: string }).cubeId)) opts.onChange?.();
      if (e.type === "pic" || e.type === "picClear") {
        const p = e.payload as { cubeId: string; scene: number; pic?: LedPic };
        const code = p.pic ? pics.put(p.cubeId, p.scene, p.pic) : pics.clear(p.cubeId, p.scene);
        // 화면은 로그 뒤 보내기에 기대지 않고 적용 직후 바로 받는다
        opts.onChange?.();
        c.send("picResult", { cubeId: p.cubeId, scene: p.scene, code });
      }
      if (e.id) c.reply(e.id, { ok: true, value: null });
    });
    c.onClose(() => log("core 끊김"));
    c.send("hello", { role: "pad", padId: "sim", fw: "sim" });
    c.send("sync", { cubes: ops.state() });
    log("core 연결됨");
  });
  const toCore = (type: string, payload: unknown) => pad.conns.forEach((c) => c.send(type, payload));
  const sync = () => toCore("sync", { cubes: [...cubes.values()] });

  // 그 큐브의 지금 배터리 · 도크 · 충전 · 저전압 · 잠듦을 모두 알린다(core는 없는 표시를 거짓으로 읽는다)
  const diag = (id: string) => {
    const c = get(id);
    const { battPct, docked, charging, lowVolt, asleep } = c;
    toCore("diag", { id, rssi: null, battPct, docked, charging, lowVolt, asleep });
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
      const was = c.xy;
      c.xy = xy;
      toCore("cube", { id, xy });
      if (!xy && was) dropDial(id);
      if (xy && !was) resetDial(id);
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
      dropDial(id);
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
        const was = c.xy;
        c.xy = null;
        // 끊긴 큐브는 sync로 끊긴 채 알린다
        if (c.link === "up") toCore("cube", { id, xy: null });
        else sync();
        if (was) dropDial(id);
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
    // 넘기기는 core가 한다. 0이 아니면 1 s마다 다시 보낸다(sendDial)
    dial(id: string, level: DialLevel) {
      get(id);
      sendDial(id, level);
    },
    // 두드림 횟수(1 · 2 · 3). 뜻은 core가 정한다
    tap(id: string, n: 1 | 2 | 3) {
      get(id);
      toCore(n === 1 ? "tap1" : n === 2 ? "tap" : "tap3", { id });
    },
    // 패드 옆 버튼 짧게: 큐브로 다루는 모니터를 다음 것으로
    padButton() {
      toCore("padButton", {});
    },
    // 켜면 diag, 끄면 sync: core는 저전압 · 잠듦을 끊김으로 보고 연결은 sync로만 되돌린다(실물은 다시 붙을 때 sync)
    lowVolt(id: string, on: boolean) {
      get(id).lowVolt = on;
      if (on) diag(id);
      else sync();
    },
    asleep(id: string, on: boolean) {
      get(id).asleep = on;
      if (on) diag(id);
      else sync();
    },
    // 끊김은 따로 보내는 메시지가 없어 전체 상태(sync)로 알린다. 끊긴 큐브는 다이얼을 보낼 수 없다
    link(id: string, link: "up" | "down") {
      get(id).link = link;
      clearLift(id);
      if (link === "down") resetDial(id);
      sync();
    },
    battery(id: string, pct: number) {
      get(id).battPct = pct;
      diag(id);
    },
    // 패드 끊김 시연: 끄면 core가 다시 붙지 못하고, 켜면 hello · sync부터 다시 보낸다
    padOff() {
      for (const id of [...liftTimers.keys()]) clearLift(id);
      for (const id of [...dialTimers.keys()]) stopDial(id);
      pad.off();
    },
    padOn: () => pad.on(),
    padIsOn: () => pad.isOn(),
    coreConnected: () => pad.conns.size > 0,
    state: () => [...cubes.values()],
    live: pics.live,
    scenes: pics.scenes,
  };

  await pad.on();
  return { ops, close: () => ops.padOff() };
}

export type Ops = Awaited<ReturnType<typeof startSim>>["ops"];
