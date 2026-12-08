import { afterEach, expect, it } from "vitest";
import { connect, pipePath, type Conn } from "@cubespace/protocol/pipe";
import type { Envelope, LedPic, PadCube } from "@cubespace/protocol";
import { startSim } from "../src/sim";

const open: { close(): void }[] = [];
afterEach(() => open.splice(0).forEach((x) => x.close()));

it("core에 hello · sync를 보내고, ops 조작을 cube · dial · sync로 옮긴다", async () => {
  const tag = `sim${process.pid}`;
  const sim = await startSim(pipePath("pad", tag));
  open.push(sim);

  const got: Envelope[] = [];
  const core: Conn = await connect(pipePath("pad", tag));
  open.push(core);
  core.onMessage((e) => got.push(e));
  await new Promise((r) => setTimeout(r, 30)); // hello · sync가 온 뒤

  sim.ops.cube("A2:F0", [40, 60]);
  sim.ops.dial("A2:F0", 2);
  sim.ops.link("A2:F1", "down");
  expect(() => sim.ops.cube("XX", null)).toThrow("없는 큐브");
  expect(() => sim.ops.dial("XX", 1)).toThrow("없는 큐브");
  const state = sim.ops.state();
  expect(state[0]!.xy).toEqual([40, 60]);
  expect(state[1]!.link).toBe("down");

  await new Promise((r) => setTimeout(r, 30));
  expect(got.map((e) => e.type)).toEqual(["hello", "sync", "cube", "dial", "sync"]);
  expect(got[3]!.payload).toEqual({ id: "A2:F0", level: 2 });
  expect((got[1]!.payload as { cubes: PadCube[] }).cubes).toHaveLength(6);

  got.length = 0;
  await core.request("rescan", {});
  expect(got.filter((e) => e.type === "sync").map((e) => e.payload)).toEqual([{ cubes: state }]);
  expect(sim.ops.state()).toEqual(state);
});

it("배터리를 바꾸면 diag를 보낸다", async () => {
  const tag = `simb${process.pid}`;
  const sim = await startSim(pipePath("pad", tag));
  open.push(sim);
  const core = await connect(pipePath("pad", tag));
  open.push(core);
  const got: Envelope[] = [];
  core.onMessage((e) => got.push(e));
  await new Promise((r) => setTimeout(r, 30));

  sim.ops.battery("A2:F2", 9);
  expect(() => sim.ops.battery("XX", 9)).toThrow("없는 큐브");
  await new Promise((r) => setTimeout(r, 30));
  expect(got.at(-1)).toMatchObject({ type: "diag", payload: { id: "A2:F2", rssi: null, battPct: 9 } });
  expect(sim.ops.state()[2]!.battPct).toBe(9);
});

it("패드를 끄면 끊기고 다시 붙지 못한다. 켜면 hello · sync부터 다시 받는다", async () => {
  const tag = `simo${process.pid}`;
  const sim = await startSim(pipePath("pad", tag));
  open.push(sim);
  const core = await connect(pipePath("pad", tag));
  open.push(core);
  const closed = new Promise<void>((r) => core.onClose(r));
  await new Promise((r) => setTimeout(r, 30));
  expect(sim.ops.coreConnected()).toBe(true);
  sim.ops.cube("A2:F0", [40, 60]);

  sim.ops.padOff();
  await closed;
  expect(sim.ops.padIsOn()).toBe(false);
  expect(sim.ops.coreConnected()).toBe(false);
  await expect(connect(pipePath("pad", tag))).rejects.toThrow();

  await sim.ops.padOn();
  expect(sim.ops.padIsOn()).toBe(true);
  const again = await connect(pipePath("pad", tag));
  open.push(again);
  const got: Envelope[] = [];
  again.onMessage((e) => got.push(e));
  await new Promise((r) => setTimeout(r, 30));
  expect(got.map((e) => e.type).slice(0, 2)).toEqual(["hello", "sync"]);
  expect((got[1]!.payload as { cubes: PadCube[] }).cubes[0]!.xy).toEqual([40, 60]);
});

// 조작 시험: 실제 pipe로 받는 쪽에서 기다린다. 살짝 들기 3초 · 다이얼 되풀이 1초 · 0 한 번 더 0.3초는 줄여 쓴다
async function rig(opts: Parameters<typeof startSim>[2] = {}) {
  const tag = `simx${process.pid}${Math.floor(Math.random() * 1e6)}`;
  const sim = await startSim(pipePath("pad", tag), () => {}, opts);
  open.push(sim);
  const core = await connect(pipePath("pad", tag));
  open.push(core);
  const got: Envelope[] = [];
  core.onMessage((e) => got.push(e));
  await new Promise((r) => setTimeout(r, 30));
  got.length = 0;
  const of = (t: string) => got.filter((e) => e.type === t).map((e) => e.payload);
  const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  return { sim, core, got, of, wait };
}

it("살짝 들면 lifted를 보내고 시간이 지나면 사라짐을 보낸다", async () => {
  const { sim, of, wait } = await rig({ holdMs: 60 });
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.lift("A2:F0");
  await wait(20);
  expect(of("cube")).toEqual([
    { id: "A2:F0", xy: [50, 60] },
    { id: "A2:F0", xy: [50, 60], lifted: true },
  ]);
  await wait(100);
  expect(of("cube").at(-1)).toEqual({ id: "A2:F0", xy: null });
  expect(sim.ops.state()[0]!.xy).toBeNull();
});

it("시간 안에 다시 놓으면 사라짐을 보내지 않는다", async () => {
  const { sim, of, wait } = await rig({ holdMs: 40 });
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.lift("A2:F0");
  sim.ops.cube("A2:F0", [51, 60]);
  await wait(120);
  expect(of("cube").some((p) => (p as { xy: unknown }).xy === null)).toBe(false);
});

it("살짝 든 큐브는 다른 큐브 때문에 보내는 sync에도 lifted로 실리고 상태에도 남는다", async () => {
  const { sim, got, wait } = await rig({ holdMs: 500 });
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.lift("A2:F0");
  sim.ops.link("A2:F1", "down");
  await wait();
  const cubes = (got.filter((e) => e.type === "sync").at(-1)!.payload as { cubes: PadCube[] }).cubes;
  expect(cubes[0]).toMatchObject({ id: "A2:F0", xy: [50, 60], lifted: true });
  expect(cubes[1]).toMatchObject({ id: "A2:F1", lifted: false });
  expect(sim.ops.state()[0]!.lifted).toBe(true);
  sim.ops.cube("A2:F0", [50, 60]); // 다시 놓아 타이머를 지운다
});

it("살짝 든 상태는 다시 놓기 · 도크 · 끊김 · 시간 · 패드 끄기에서 풀린다", async () => {
  const { sim, wait } = await rig({ holdMs: 40 });
  const lifted = () => sim.ops.state()[0]!.lifted;
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.lift("A2:F0");
  sim.ops.cube("A2:F0", [52, 60]);
  expect(lifted()).toBe(false);
  sim.ops.lift("A2:F0");
  sim.ops.dock("A2:F0", true);
  expect(lifted()).toBe(false);
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.lift("A2:F0");
  sim.ops.link("A2:F0", "down");
  expect(lifted()).toBe(false);
  sim.ops.link("A2:F0", "up");
  sim.ops.lift("A2:F0");
  await wait(100);
  expect(sim.ops.state()[0]).toMatchObject({ xy: null, lifted: false });
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.lift("A2:F0");
  sim.ops.padOff();
  expect(lifted()).toBe(false);
});

it("패드 밖 큐브는 살짝 들 수 없다", async () => {
  const { sim } = await rig();
  expect(() => sim.ops.lift("A2:F1")).toThrow();
});

it("도크에 두면 패드에서 빼고 도크와 충전을 알린다", async () => {
  const { sim, of, wait } = await rig();
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.dock("A2:F0", true);
  await wait();
  expect(of("cube").at(-1)).toEqual({ id: "A2:F0", xy: null });
  expect(of("diag").at(-1)).toMatchObject({ id: "A2:F0", docked: true, charging: true });
});

it("도크 전원을 끄면 도크의 큐브가 충전을 멈추고, 켜면 다시 충전한다", async () => {
  const { sim, of, wait } = await rig();
  sim.ops.dock("A2:F0", true);
  sim.ops.dockPower(false);
  await wait();
  expect(sim.ops.dockPowerIsOn()).toBe(false);
  expect(of("diag").at(-1)).toMatchObject({ id: "A2:F0", docked: true, charging: false });
  sim.ops.dockPower(true);
  await wait();
  expect(of("diag").at(-1)).toMatchObject({ id: "A2:F0", docked: true, charging: true });
});

it("패드에 놓으면 도크에서 빠진다", async () => {
  const { sim, of, wait } = await rig();
  sim.ops.dock("A2:F0", true);
  sim.ops.cube("A2:F0", [40, 40]);
  await wait();
  expect(of("diag").at(-1)).toMatchObject({ id: "A2:F0", docked: false, charging: false });
});

it("배터리만 바꿔도 diag에 도크 · 충전이 실리고, sync의 큐브에도 실린다", async () => {
  const { sim, of, got, wait } = await rig();
  sim.ops.dock("A2:F0", true);
  sim.ops.battery("A2:F0", 50);
  sim.ops.link("A2:F1", "down");
  await wait();
  expect(of("diag").at(-1)).toMatchObject({ id: "A2:F0", battPct: 50, docked: true, charging: true });
  const cubes = (got.filter((e) => e.type === "sync").at(-1)!.payload as { cubes: PadCube[] }).cubes;
  expect(cubes[0]).toMatchObject({ docked: true, charging: true });
  expect(cubes[1]).toMatchObject({ docked: false, charging: false });
});

it("find를 받으면 알린다", async () => {
  const found: string[] = [];
  const { core, wait } = await rig({ onFind: (id) => found.push(id) });
  core.send("find", { cubeId: "A2:F0" });
  await wait();
  expect(found).toEqual(["A2:F0"]);
});

// 실물 큐브 · 패드처럼: 다이얼 되풀이 · 들 때 0 · 두드림 · 저전압 · 잠듦 · 옆 버튼
it("다이얼을 0이 아닌 단계에 두면 1 s마다 다시 보내고, 0으로 세우면 0을 한 번 더(0.3 s 뒤) 보낸 뒤 멈춘다", async () => {
  const { sim, of, wait } = await rig({ repeatMs: 40, zeroAgainMs: 15 });
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.dial("A2:F0", 1);
  await wait(100);
  const ones = of("dial").length;
  expect(ones).toBeGreaterThanOrEqual(3);
  expect(of("dial").every((p) => (p as { level: number }).level === 1)).toBe(true);
  sim.ops.dial("A2:F0", 0);
  await wait(100);
  expect(of("dial").slice(ones)).toEqual([
    { id: "A2:F0", level: 0 },
    { id: "A2:F0", level: 0 },
  ]);
});

it("돌려 둔 채 들거나 빼면 removed(살짝 뜸 · 빼기)를 먼저, 다이얼 0을 그다음에 보내고 되풀이를 멈춘다", async () => {
  const { sim, got, wait } = await rig({ repeatMs: 40, zeroAgainMs: 1000, holdMs: 1000 });
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.dial("A2:F0", 2);
  sim.ops.lift("A2:F0");
  await wait(20);
  const after = got.slice(got.findIndex((e) => e.type === "cube" && (e.payload as { lifted?: boolean }).lifted));
  expect(after.map((e) => e.type).slice(0, 2)).toEqual(["cube", "dial"]);
  expect(after[1]!.payload).toEqual({ id: "A2:F0", level: 0 });
  sim.ops.cube("A2:F0", [50, 60]);
  sim.ops.dial("A2:F1", -1);
  sim.ops.cube("A2:F1", [120, 60]);
  sim.ops.dial("A2:F1", -1);
  sim.ops.cube("A2:F1", null);
  await wait(100);
  const tail = got.slice(-2).map((e) => [e.type, e.payload]);
  expect(tail).toEqual([
    ["cube", { id: "A2:F1", xy: null }],
    ["dial", { id: "A2:F1", level: 0 }],
  ]);
});

it("두드림 한 번 · 두 번 · 세 번은 tap1 · tap · tap3, 옆 버튼은 padButton", async () => {
  const { sim, got, wait } = await rig();
  sim.ops.tap("A2:F0", 1);
  sim.ops.tap("A2:F0", 2);
  sim.ops.tap("A2:F0", 3);
  sim.ops.padButton();
  expect(() => sim.ops.tap("XX", 1)).toThrow("없는 큐브");
  await wait();
  expect(got.map((e) => [e.type, e.payload])).toEqual([
    ["tap1", { id: "A2:F0" }],
    ["tap", { id: "A2:F0" }],
    ["tap3", { id: "A2:F0" }],
    ["padButton", {}],
  ]);
});

it("저전압 · 잠듦을 켜면 diag에 모든 표시를 싣고, 끄면 sync로 알린다(연결을 되돌리려면 sync가 필요하다)", async () => {
  const { sim, of, got, wait } = await rig();
  sim.ops.dock("A2:F0", true);
  sim.ops.lowVolt("A2:F0", true);
  sim.ops.asleep("A2:F0", true);
  await wait();
  expect(of("diag").at(-1)).toMatchObject({ id: "A2:F0", docked: true, lowVolt: true, asleep: true });
  const n = got.length;
  sim.ops.lowVolt("A2:F0", false);
  await wait();
  expect(got.slice(n).map((e) => e.type)).toEqual(["sync"]);
  const cubes = (got.at(-1)!.payload as { cubes: PadCube[] }).cubes;
  expect(cubes[0]).toMatchObject({ link: "up", lowVolt: false, asleep: true });
});

const PIC: LedPic = { loop: true, palette: ["#FF0000"], frames: [{ ms: 100, px: Array(64).fill(1) }] };

it("pic을 받으면 picResult code 0, 장면 0이면 그 큐브의 지금 그림, picClear(0)을 받으면 지우고 led로는 지우지 않는다", async () => {
  const { sim, core, of, wait } = await rig();
  core.send("pic", { cubeId: "A2:F0", scene: 0, pic: PIC });
  await wait();
  expect(of("picResult")).toEqual([{ cubeId: "A2:F0", scene: 0, code: 0 }]);
  expect(sim.ops.live("A2:F0")?.pic).toEqual(PIC);
  expect(sim.ops.live("A2:F1")).toBeNull();
  core.send("picClear", { cubeId: "A2:F0", scene: 0 });
  await wait();
  expect(sim.ops.live("A2:F0")).toBeNull();
  expect(of("picResult").at(-1)).toEqual({ cubeId: "A2:F0", scene: 0, code: 0 });
  core.send("pic", { cubeId: "A2:F0", scene: 0, pic: PIC });
  core.send("led", { cubeId: "A2:F0", glyph: "A", color: "#FF0000", blink: false });
  await wait();
  expect(sim.ops.live("A2:F0")?.pic).toEqual(PIC);
});

it("캐릭터 장면 · 255 지우기는 저장 · 지우고 code 0만 돌려준다", async () => {
  const { sim, core, of, wait } = await rig();
  core.send("pic", { cubeId: "A2:F0", scene: 5, pic: PIC });
  core.send("pic", { cubeId: "A2:F0", scene: 9, pic: PIC });
  core.send("pic", { cubeId: "A2:F0", scene: 100, pic: PIC }); // 캐릭터 장면
  core.send("pic", { cubeId: "A2:F0", scene: 0, pic: PIC });
  await wait();
  expect([...sim.ops.scenes("A2:F0").keys()]).toEqual([5, 9]);
  expect(sim.ops.live("A2:F0")).not.toBeNull();
  core.send("picClear", { cubeId: "A2:F0", scene: 5 });
  await wait();
  expect([...sim.ops.scenes("A2:F0").keys()]).toEqual([9]);
  core.send("picClear", { cubeId: "A2:F0", scene: 255 });
  await wait();
  expect(sim.ops.scenes("A2:F0").size).toBe(0);
  expect(sim.ops.live("A2:F0")).toBeNull();
  expect(of("picResult").every((p) => (p as { code: number }).code === 0)).toBe(true);
  expect(of("picResult")).toHaveLength(6);
});

it("그림 상태가 바뀌면 바로 화면 상태를 내보낸다", async () => {
  let n = 0;
  const { core, wait } = await rig({ onChange: () => n++ });
  core.send("pic", { cubeId: "A2:F0", scene: 0, pic: PIC });
  await wait();
  expect(n).toBe(1);
  core.send("picClear", { cubeId: "A2:F0", scene: 0 });
  await wait();
  expect(n).toBe(2);
});
