import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PIC_CODE, picKey, type AiRun, type CoreToPad, type LedPic, type PadCube } from "@cubespace/protocol";
import { bindWindow } from "../src/bind";
import { createPicSync } from "../src/picSync";
import { seedDev } from "../src/seed";
import { createStore, type Store } from "../src/store";
import { A, B, C_OFF_PAD, D_DOWN, rig } from "./rig";

// core가 큐브마다 어떤 그림을 보낼지 정하고, 보낸 것 · 결과를 적는다(장면 0 = 지금 그림, 255 = 모두 지우기)

const pic = (color: string): LedPic => ({
  loop: false,
  palette: [color],
  frames: [{ ms: 100, px: Array<number>(64).fill(1) }],
});
const P = pic("#FF0000");
const Q = pic("#00FF00");

type Pic = { cubeId: string; scene: number; pic?: LedPic };
const brief = (type: string, x: Pic) => `${type} ${x.cubeId} ${x.scene}`;
const briefs = (m: CoreToPad[]) => m.map((x) => brief(x.type, x.payload as Pic));

describe("createPicSync", () => {
  let store: Store;
  let pics: ReturnType<typeof createPicSync>;
  const cube = () => store.get().cubes[0]!;
  const plan = () => pics.plan(store.get());
  const send = () => {
    const m = plan();
    pics.sent(m);
    return briefs(m);
  };

  // A만 붙어 있고 올린 기록은 비어 있다. 장면 0(안 묶임 = 지우기)은 먼저 끝내 둔다
  beforeEach(() => {
    store = createStore();
    seedDev(store);
    store.change((s) => {
      s.cubes[0]!.link = "up";
      s.cubes[0]!.sentScenes = {};
      s.cubes[1]!.sentScenes = {};
    });
    pics = createPicSync(store);
    expect(send()).toEqual([`picClear ${A} 0`]);
    pics.result(A, 0, 0);
  });

  it("붙은 큐브에 sentScenes와 다른 캐릭터 장면만 pic으로, 끊긴 큐브에는 보내지 않는다", () => {
    store.change((s) => {
      s.led.scenes[9] = P;
      s.led.scenes[10] = Q;
      s.cubes[0]!.sentScenes = { 9: picKey(P) };
    });
    const m = plan();
    expect(briefs(m)).toEqual([`pic ${A} 10`]); // B(끊김)에는 없다
    expect(m[0]!.payload).toMatchObject({ pic: Q });
    store.change((s) => (s.cubes[0]!.sentScenes = { 9: picKey(Q) }));
    expect(briefs(plan())).toEqual([`pic ${A} 9`, `pic ${A} 10`]);
  });

  it("기본으로 되돌린 장면은 picClear, 성공하면 sentScenes에서 지운다", () => {
    store.change((s) => (s.cubes[0]!.sentScenes = { 9: picKey(P) }));
    expect(send()).toEqual([`picClear ${A} 9`]);
    pics.result(A, 9, 0);
    expect(cube().sentScenes).toEqual({});
    expect(plan()).toEqual([]);
  });

  it("sentScenes가 undefined인 큐브는 picClear(255)를 맨 먼저, 성공하면 sentScenes = {} 뒤 사용자 장면을 올린다", () => {
    pics = createPicSync(store); // 처음 보는 큐브라 장면 0 기억도 없다
    store.change((s) => {
      delete s.cubes[0]!.sentScenes;
      s.led.scenes[9] = P;
    });
    expect(send()).toEqual([`picClear ${A} 255`, `picClear ${A} 0`]);
    pics.result(A, 0, 0);
    expect(plan()).toEqual([]); // 전부 지우기가 끝나기 전에는 사용자 장면을 올리지 않는다
    pics.result(A, 255, 0);
    expect(cube().sentScenes).toEqual({});
    expect(send()).toEqual([`pic ${A} 9`]);
  });

  it("성공 결과면 sentScenes[scene] = 보낼 때 고정한 picKey, ledSync ok", () => {
    store.change((s) => (s.led.scenes[9] = P));
    expect(send()).toEqual([`pic ${A} 9`]);
    expect(store.get().ledSync).toContainEqual({ cubeId: A, scene: 9, state: "sending" });
    pics.result(A, 9, 0);
    expect(cube().sentScenes).toEqual({ 9: picKey(P) });
    expect(store.get().ledSync).toContainEqual({ cubeId: A, scene: 9, state: "ok" });
    expect(store.get().ledSync.filter((e) => e.scene === 9)).toHaveLength(1); // 장면마다 한 줄
    expect(plan()).toEqual([]);
  });

  it("보내는 중에 그림이 A→B로 바뀌면 A의 성공은 A로 적고, 다음 plan에서 B를 보낸다", () => {
    store.change((s) => (s.led.scenes[9] = P));
    send();
    store.change((s) => (s.led.scenes[9] = Q));
    expect(plan()).toEqual([]); // 기다리는 동안 같은 장면은 다시 내지 않는다
    pics.result(A, 9, 0);
    expect(cube().sentScenes).toEqual({ 9: picKey(P) });
    const m = plan();
    expect(briefs(m)).toEqual([`pic ${A} 9`]);
    expect(m[0]!.payload).toMatchObject({ pic: Q });
  });

  it("실패 결과면 ledSync failed + code, 같은 대상은 다시 보내지 않고, 대상이 바뀌거나 다시 붙거나 resendScenes면 다시 보낸다", () => {
    store.change((s) => (s.led.scenes[9] = P));
    send();
    pics.result(A, 9, 3);
    expect(store.get().ledSync).toContainEqual({ cubeId: A, scene: 9, state: "failed", code: 3 });
    expect(cube().sentScenes).toEqual({});
    expect(plan()).toEqual([]);
    // 대상이 바뀜
    store.change((s) => (s.led.scenes[9] = Q));
    expect(send()).toEqual([`pic ${A} 9`]);
    pics.result(A, 9, 100);
    expect(plan()).toEqual([]);
    // 다시 붙음: 장면 0 상태도 한 번 다시 보낸다
    pics.cubeDown(A);
    expect(send()).toEqual([`picClear ${A} 0`, `pic ${A} 9`]);
    pics.result(A, 0, 0);
    pics.result(A, 9, 1);
    expect(plan()).toEqual([]);
    // resendScenes: 모름 → 전부 지우기 → 다시 올리기
    store.change((s) => delete s.cubes[0]!.sentScenes);
    expect(send()).toEqual([`picClear ${A} 255`]);
    pics.result(A, 255, 0);
    expect(send()).toEqual([`pic ${A} 9`]);
  });

  // A가 메모장 창을 맡고, 메모장 그림 P가 장면 0으로 올라가 있다
  const liveP = () => {
    store.change((s) => {
      s.windows = [{ id: "w1", app: "메모장", title: "할 일", owner: "A", status: "linked" }];
      s.cubes[0]!.window = "w1";
      s.led.apps["메모장"] = P;
    });
    expect(send()).toEqual([`pic ${A} 0`]);
    pics.result(A, 0, 0);
  };

  it("pad-usb가 스스로 다시 올린 장면 0이 끝내 실패하면(기다리지 않던 실패) 한 번 다시 보내고, 또 실패하면 보류", () => {
    liveP();
    expect(plan()).toEqual([]);
    const before = store.get();
    pics.result(A, 0, PIC_CODE.storeFail); // 방향이 바뀌어 다시 올린 것이 두 번 실패해 큐브가 led로 돌아갔다
    expect(store.get()).toBe(before);
    expect(send()).toEqual([`pic ${A} 0`]);
    pics.result(A, 0, PIC_CODE.storeFail);
    expect(store.get().ledSync).toContainEqual({ cubeId: A, scene: 0, state: "failed", code: PIC_CODE.storeFail });
    expect(plan()).toEqual([]);
  });

  it("기다리지 않던 장면 0 성공 · 캐릭터 장면 실패는 기억을 바꾸지 않는다", () => {
    liveP();
    pics.result(A, 0, 0);
    pics.result(A, 9, PIC_CODE.storeFail);
    expect(plan()).toEqual([]);
  });

  it("전부 지우기를 보내면 장면 0도 지워지므로 떠 있던 그림을 그 뒤에 다시 보낸다", () => {
    liveP();
    store.change((s) => delete s.cubes[0]!.sentScenes); // resendScenes
    expect(send()).toEqual([`picClear ${A} 255`]);
    expect(send()).toEqual([`pic ${A} 0`]);
    pics.result(A, 255, 0);
    pics.result(A, 0, 0);
    expect(plan()).toEqual([]);
  });

  it("장면 0을 올리는 중에 전부 지우기를 보내면 다시 보내지 않는다(올리는 그림이 그 뒤에 남는다)", () => {
    store.change((s) => {
      s.windows = [{ id: "w1", app: "메모장", title: "할 일", owner: "A", status: "linked" }];
      s.cubes[0]!.window = "w1";
      s.led.apps["메모장"] = P;
    });
    expect(send()).toEqual([`pic ${A} 0`]);
    store.change((s) => delete s.cubes[0]!.sentScenes);
    expect(send()).toEqual([`picClear ${A} 255`]);
    pics.result(A, 255, 0);
    pics.result(A, 0, 0);
    expect(plan()).toEqual([]);
  });

  it("그림 없는 장면 0 기억(지우기)은 전부 지우기 뒤에도 맞으므로 다시 보내지 않는다", () => {
    store.change((s) => delete s.cubes[0]!.sentScenes);
    expect(send()).toEqual([`picClear ${A} 255`]);
    pics.result(A, 255, 0);
    expect(plan()).toEqual([]);
  });

  it("기다리는 요청이 없는 결과는 버린다", () => {
    const before = store.get();
    pics.result(A, 9, 0);
    pics.result(B, 0, 3);
    pics.result(A, 0, 0); // 이미 받은 결과가 또 옴(pad-usb가 스스로 다시 올린 장면 0)
    expect(store.get()).toBe(before);
    store.change((s) => (s.led.scenes[9] = P));
    send();
    pics.result(A, 9, 0);
    const after = store.get();
    pics.result(A, 9, 4);
    expect(store.get()).toBe(after);
    expect(cube().sentScenes).toEqual({ 9: picKey(P) });
  });
});

describe("padLink", () => {
  type R = Awaited<ReturnType<typeof rig>>;
  let r: R;
  type Cursor = { pic: number; picClear: number };
  let seen: Cursor;
  let acked: Cursor;
  // 그 자리 뒤로 새로 보낸 pic · picClear(종류끼리 순서는 위 시험이 본다)
  const since = (at: Cursor) => {
    const pic = r.pad.sent("pic").slice(at.pic) as Pic[];
    const picClear = r.pad.sent("picClear").slice(at.picClear) as Pic[];
    at.pic += pic.length;
    at.picClear += picClear.length;
    return [...pic.map((x) => ({ ...x, type: "pic" })), ...picClear.map((x) => ({ ...x, type: "picClear" }))];
  };
  const fresh = () => since(seen);
  const news = () =>
    fresh()
      .map((x) => brief(x.type, x))
      .sort();
  // 아직 답하지 않은 것에 모두 같은 결과로 답한다(답이 새 보내기를 부르면 그것도)
  const ack = (code = 0) => {
    for (let m = since(acked); m.length; m = since(acked))
      for (const x of m) r.pad.send("picResult", { cubeId: x.cubeId, scene: x.scene, code });
  };
  const pads = (a: Partial<PadCube> = {}): PadCube[] => [
    { id: A, xy: [40, 60], link: "up", battPct: 80, ...a },
    { id: B, xy: [150, 60], link: "up", battPct: 80 },
    { id: C_OFF_PAD, xy: null, link: "up", battPct: 80 },
    { id: D_DOWN, xy: [100, 100], link: "down", battPct: null },
  ];
  const run = (phase: AiRun["phase"]): AiRun => ({
    phase,
    task: "일",
    step: 1,
    usage: "u3",
    stage: "implement",
    name: "버그 고치기",
    frame: "dev",
    frameVersion: 1,
    stages: [],
    at: 0,
    flow: [],
    workDir: "/w",
    read: [],
  });

  beforeEach(async () => {
    vi.useFakeTimers();
    seen = { pic: 0, picClear: 0 };
    acked = { pic: 0, picClear: 0 };
    r = await rig({ w1: { exe: "drawing.exe" }, w2: { exe: "reader.exe" } });
    // 붙은 A · B · C: 처음이라 모두 지우기와 장면 0(그림 없음)을 보냈다
    expect(news()).toEqual([A, B, C_OFF_PAD].flatMap((id) => [`picClear ${id} 0`, `picClear ${id} 255`]).sort());
    ack();
  });
  afterEach(() => vi.useRealTimers());

  it("장면 0: 앱 그림 있는 창을 묶으면 pic(0), 그림 없는 창으로 바꾸면 picClear(0)", async () => {
    await r.api.setAppPic("메모장", P);
    expect(news()).toEqual([]); // 메모장(w3)을 맡은 큐브가 없다
    r.store.change((s) => bindWindow(s, s.cubes[0]!, "w3"));
    const m = fresh();
    expect(m.map((x) => brief(x.type, x))).toEqual([`pic ${A} 0`]);
    expect(m[0]!.pic).toEqual(P);
    r.pad.send("picResult", { cubeId: A, scene: 0, code: 0 });
    r.store.change((s) => bindWindow(s, s.cubes[0]!, "w1")); // 기본 그림이 없는 창
    expect(news()).toEqual([`picClear ${A} 0`]);
    r.pad.send("picResult", { cubeId: A, scene: 0, code: 0 });
    // 올리는 중이어도 지우기는 바로 보낸다(pad-usb가 그 올리기를 버린다)
    r.store.change((s) => bindWindow(s, s.cubes[0]!, "w3"));
    expect(news()).toEqual([`pic ${A} 0`]);
    r.store.change((s) => bindWindow(s, s.cubes[0]!, "w1"));
    expect(news()).toEqual([`picClear ${A} 0`]);
    r.pad.send("picResult", { cubeId: A, scene: 0, code: 0 });
    expect(r.store.get().ledSync).toContainEqual({ cubeId: A, scene: 0, state: "ok" });
  });

  it("다시 붙은 큐브에는 장면 0 상태를 한 번 보낸다(그림 없음이면 picClear(0))", async () => {
    r.pad.send("sync", { cubes: pads({ link: "down" }) });
    expect(news()).toEqual([]);
    r.pad.send("sync", { cubes: pads() });
    expect(news()).toEqual([`picClear ${A} 0`]);
    ack();
    r.store.change((s) => (s.cubes[0]!.battPct = 50));
    expect(news()).toEqual([]);
    await r.api.setAppPic("drawing", P); // A ↔ w1
    expect(news()).toEqual([`pic ${A} 0`]);
    ack();
    r.pad.send("sync", { cubes: pads({ link: "down" }) });
    r.pad.send("sync", { cubes: pads() });
    expect(news()).toEqual([`pic ${A} 0`]);
  });

  it("AI 작업이 run이 되면 과정 번호 · 진행 점 그림으로 바꿔 올리고, done이 되면 프리셋 그림을 다시 보낸다", async () => {
    r.store.change((s) => (s.usages.find((u) => u.id === "u3")!.led = P)); // A의 세팅은 u3
    expect(news()).toEqual([]);
    await r.api.setMode(0, "ai");
    expect(news()).toEqual([`pic ${A} 0`]);
    ack();
    r.store.change((s) => (s.cubes[0]!.ai = run("run")));
    expect(news()).toEqual([`pic ${A} 0`]); // 패드 위 큐브: 과정 번호와 점
    ack();
    r.store.change((s) => (s.cubes[0]!.ai!.phase = "done"));
    expect(news()).toEqual([`pic ${A} 0`]);
  });

  it("전부 지우기가 실패한 뒤 resendScenes면 picClear(255)를 다시 보낸다", async () => {
    await r.api.resendScenes();
    expect(news()).toEqual([`picClear ${A} 255`, `picClear ${B} 255`, `picClear ${C_OFF_PAD} 255`]);
    ack(PIC_CODE.timeout);
    expect(r.store.get().ledSync).toContainEqual({ cubeId: A, scene: 255, state: "failed", code: PIC_CODE.timeout });
    r.store.change((s) => (s.cubes[0]!.battPct = 50));
    expect(news()).toEqual([]); // 실패 보류
    await r.api.resendScenes();
    expect(r.store.get().ledSync.filter((e) => e.state === "failed")).toEqual([]);
    expect(news()).toEqual([`picClear ${A} 255`, `picClear ${B} 255`, `picClear ${C_OFF_PAD} 255`]);
    ack();
    expect(r.cube(A).sentScenes).toEqual({});
  });

  it("캐릭터 장면 · 장면 0의 실패 보류도 resendScenes면 풀려 다시 보낸다", async () => {
    await r.api.setScenePic(9, P);
    await r.api.setAppPic("drawing", Q); // A ↔ w1
    expect(news()).toEqual([`pic ${A} 0`, `pic ${A} 9`, `pic ${B} 9`, `pic ${C_OFF_PAD} 9`]);
    ack(PIC_CODE.storeFail);
    r.store.change((s) => (s.cubes[0]!.battPct = 50));
    expect(news()).toEqual([]); // 실패 보류
    await r.api.resendScenes();
    expect(news()).toEqual([`pic ${A} 0`, `picClear ${A} 255`, `picClear ${B} 255`, `picClear ${C_OFF_PAD} 255`]);
    ack();
    expect(news()).toEqual([`pic ${A} 9`, `pic ${B} 9`, `pic ${C_OFF_PAD} 9`]);
    expect(r.cube(A).sentScenes).toEqual({ 9: picKey(P) });
  });

  it("실패한 장면을 기본으로 되돌렸다가 같은 그림을 다시 저장하면 다시 보낸다", async () => {
    await r.api.setScenePic(9, P);
    expect(news()).toEqual([`pic ${A} 9`, `pic ${B} 9`, `pic ${C_OFF_PAD} 9`]);
    ack(PIC_CODE.storeFail);
    await r.api.setScenePic(9, null); // 큐브에 올린 것이 없어 보낼 것도 없다
    expect(news()).toEqual([]);
    await r.api.setScenePic(9, P);
    expect(news()).toEqual([`pic ${A} 9`, `pic ${B} 9`, `pic ${C_OFF_PAD} 9`]);
  });

  it("실패한 장면의 대상이 이미 올린 그림이나 기본으로 바뀌어 보낼 것이 없으면 실패 표시를 지운다", async () => {
    await r.api.setScenePic(9, Q);
    ack();
    await r.api.setScenePic(9, P);
    await r.api.setScenePic(10, P);
    ack(PIC_CODE.storeFail);
    fresh();
    const failed = () => r.store.get().ledSync.filter((e) => e.cubeId === A && e.state === "failed");
    expect(failed().map((e) => e.scene)).toEqual([9, 10]);
    await r.api.setScenePic(9, Q); // 이미 올린 그림
    await r.api.setScenePic(10, null); // 기본
    expect(news()).toEqual([]);
    expect(failed()).toEqual([]);
    await r.api.setScenePic(9, P);
    expect(news()).toEqual([`pic ${A} 9`, `pic ${B} 9`, `pic ${C_OFF_PAD} 9`]);
  });

  it("기다리지 않던 장면 0 실패가 오면(pad-usb가 스스로 다시 올린 것) 바로 한 번 다시 보낸다", async () => {
    await r.api.setAppPic("drawing", P); // A ↔ w1
    expect(news()).toEqual([`pic ${A} 0`]);
    ack();
    r.pad.send("picResult", { cubeId: A, scene: 0, code: PIC_CODE.storeFail });
    expect(news()).toEqual([`pic ${A} 0`]);
    ack(PIC_CODE.storeFail);
    expect(r.store.get().ledSync).toContainEqual({ cubeId: A, scene: 0, state: "failed", code: PIC_CODE.storeFail });
    r.store.change((s) => (s.cubes[0]!.battPct = 50));
    expect(news()).toEqual([]); // 두 번째는 보통 실패처럼 보류
  });

  it("resendScenes면 떠 있는 장면 0 그림도 전부 지우기 뒤에 다시 올린다", async () => {
    await r.api.setAppPic("drawing", P); // A ↔ w1
    expect(news()).toEqual([`pic ${A} 0`]);
    ack();
    await r.api.resendScenes();
    expect(news()).toEqual([`pic ${A} 0`, `picClear ${A} 255`, `picClear ${B} 255`, `picClear ${C_OFF_PAD} 255`]);
    expect(r.store.get().ledSync).toContainEqual({ cubeId: A, scene: 0, state: "sending" });
    ack();
    expect(r.store.get().ledSync).toContainEqual({ cubeId: A, scene: 0, state: "ok" });
    expect(news()).toEqual([]);
  });

  it("잠듦 · 저전압으로 down이 되거나 등록 해제되면 cubeDown", async () => {
    await r.api.setScenePic(9, P);
    expect(news()).toEqual([`pic ${A} 9`, `pic ${B} 9`, `pic ${C_OFF_PAD} 9`]);
    r.pad.send("diag", { id: A, rssi: null, battPct: 80, asleep: true });
    r.pad.send("diag", { id: B, rssi: null, battPct: 3, lowVolt: true });
    const oldC = structuredClone(r.cube(C_OFF_PAD));
    await r.api.unregisterCube(2);
    // 끊기거나 등록 해제된 큐브의 기다림을 지운다: 보내는 중 표시가 없고, 늦게 온 결과는 버린다
    expect(r.store.get().ledSync.filter((e) => e.state === "sending")).toEqual([]);
    expect(r.store.get().ledSync.some((e) => e.cubeId === C_OFF_PAD)).toBe(false);
    for (const id of [A, B, C_OFF_PAD]) r.pad.send("picResult", { cubeId: id, scene: 9, code: 0 });
    expect(r.cube(A).sentScenes).toEqual({});
    expect(r.cube(B).sentScenes).toEqual({});
    expect(news()).toEqual([]);
    // 다시 붙으면(다시 등록하면) 장면 0과 못 올린 장면을 다시 보낸다
    r.pad.send("sync", { cubes: pads() });
    r.store.change((s) => s.cubes.push(oldC));
    expect(news()).toEqual(
      [
        `picClear ${A} 0`,
        `pic ${A} 9`,
        `picClear ${C_OFF_PAD} 0`,
        `pic ${C_OFF_PAD} 9`,
        `picClear ${B} 0`,
        `pic ${B} 9`,
      ].sort(),
    );
  });
});
