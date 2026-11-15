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
