import { afterEach, expect, it } from "vitest";
import { connect, pipePath, type Conn } from "@cubespace/protocol/pipe";
import type { Envelope, PadCube } from "@cubespace/protocol";
import { startSim } from "../src/sim";

const open: { close(): void }[] = [];
afterEach(() => open.splice(0).forEach((x) => x.close()));

it("core에 hello · sync를 보내고, ops 조작을 cube · button · sync로 옮긴다", async () => {
  const tag = `sim${process.pid}`;
  const sim = await startSim(pipePath("pad", tag));
  open.push(sim);

  const got: Envelope[] = [];
  const core: Conn = await connect(pipePath("pad", tag));
  open.push(core);
  core.onMessage((e) => got.push(e));
  await new Promise((r) => setTimeout(r, 30)); // hello · sync가 온 뒤

  sim.ops.cube("A2:F0", [40, 60]);
  sim.ops.turn("A2:F0", "cw");
  sim.ops.link("A2:F1", "down");
  expect(() => sim.ops.cube("XX", null)).toThrow("없는 큐브");
  expect(() => sim.ops.turn("XX", "cw")).toThrow("없는 큐브");
  const state = sim.ops.state();
  expect(state[0]!.xy).toEqual([40, 60]);
  expect(state[1]!.link).toBe("down");

  await new Promise((r) => setTimeout(r, 30));
  expect(got.map((e) => e.type)).toEqual(["hello", "sync", "cube", "turn", "sync"]);
  expect(got[3]!.payload).toEqual({ id: "A2:F0", dir: "cw" });
  expect((got[1]!.payload as { cubes: PadCube[] }).cubes).toHaveLength(6);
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

// 조작 시험: 실제 pipe로 받는 쪽에서 기다린다. 살짝 들기 3초는 holdMs: 30으로 줄인다
async function rig(opts: { onFind?: (id: string) => void; holdMs?: number } = {}) {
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
