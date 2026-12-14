import { afterAll, beforeAll, expect, it } from "vitest";
import { pipePath } from "@cubespace/protocol/pipe";
import type { WindowCommand } from "@cubespace/protocol";
import { bindWindow, PICK_3X3 } from "../../core/src/bind";
import { createPadLink } from "../../core/src/padLink";
import { attachPicker } from "../../core/src/picker";
import { seedDev } from "../../core/src/seed";
import { createStore } from "../../core/src/store";
import { supervise } from "../../core/src/supervisor";
import { createWinLink } from "../../core/src/winLink";
import { startFakeWin } from "../src/fakeWin";
import { startSim } from "../src/sim";

// 화면 없이 조작 함수로 시뮬레이터를 움직이고, core index.ts와 같은 배선이 pipe로 받는지 본다
const tag = `wc${process.pid}`;
const store = createStore();
seedDev(store);
const side = { command: (h: string, c: WindowCommand) => win.command(h, c) };
const pad = createPadLink(store, { ...side, geometry: () => win.geometry() });
const win = createWinLink(store);
const picker = attachPicker(store, (h) => win.command(h, "minOnly"));
let kids: { stop(): void }[] = [];
let sim: Awaited<ReturnType<typeof startSim>>;
let fake: Awaited<ReturnType<typeof startFakeWin>>;

async function until(ok: () => boolean, ms = 2000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("기다리다 시간 초과");
    await new Promise((r) => setTimeout(r, 20));
  }
}

beforeAll(async () => {
  // core가 먼저 붙어 보고, 시뮬레이터는 그 뒤에 켜진다
  kids = [
    supervise({ name: "win", pipe: pipePath("win", tag), onConn: (c) => void win.attach(c) }),
    supervise({ name: "pad", pipe: pipePath("pad", tag), onConn: (c) => pad.attach(c) }),
  ];
  sim = await startSim(pipePath("pad", tag));
  fake = await startFakeWin(pipePath("win", tag), () => {});
  await fake.enable(true);
});

afterAll(() => {
  kids.forEach((k) => k.stop());
  picker.stop();
  sim.close();
  fake.stop();
});

it("가상 패드에서 큐브를 놓고 돌리면 core에 고르기 목록이 열리고, 창을 묶으면 가짜 창이 배치를 받는다", async () => {
  sim.ops.cube("A2:F0", [40, 60]);
  await until(() => store.get().cubes[0]!.xy?.[0] === 40);
  await until(() => store.get().windows.length === 10);
  sim.ops.dial("A2:F0", 1);
  await until(() => store.get().picker?.slot === 0);
  expect(store.get().picker!.items.some((i) => i.id === "1008")).toBe(false); // 관리자 권한 창(taskmgr)은 후보에 없다
  sim.ops.dial("A2:F0", 0); // 0으로 되돌리면 확정하고 닫는다
  await until(() => store.get().picker === null);
  store.change((s) => bindWindow(s, s.cubes[0]!, "1001")); // 칸 넘기기는 core 고르기 시험이 가짜 시계로 본다
  if (PICK_3X3) {
    // 묶은 창은 첫 이동 전까지 배치에 들지 않는다. 오른쪽 위 꼭짓점 칸으로 밀고 멈추면 화면 오른쪽 위 4분의 1로 간다
    expect(store.get().cubes[0]!.pick).toBe("wait");
    sim.ops.cube("A2:F0", [160, 30]);
    await until(() => fake.layout().some((i) => i.hwnd === "1001"), 5000); // 멈춘 뒤 3 s에 확정
    expect(fake.layout().find((i) => i.hwnd === "1001")!.rect).toEqual([1 / 2, 0, 1, 1 / 2]); // 오른쪽 위 꼭짓점 = 4분할
    sim.ops.cube("A2:F0", [40, 60]); // 다음 시험은 처음 자리를 본다
    await until(() => store.get().cubes[0]!.xy?.[0] === 40);
  } else {
    // 3 × 3 고르기를 끄면 묶은 창은 기다리지 않고 곧바로 나누기 배치에 든다
    expect(store.get().cubes[0]!.pick).toBeUndefined();
    await until(() => fake.layout().some((i) => i.hwnd === "1001"));
  }
}, 15_000); // 1/9 확정에 3 s를 기다린다

it("가상 패드를 껐다 켜면 3초 안에 다시 붙고 자리가 돌아온다", async () => {
  sim.ops.padOff();
  await until(() => store.get().pad.session === "lost");
  expect(pad.cubes()).toEqual([]); // 끊기면 패드가 알려 준 큐브를 잊는다
  await sim.ops.padOn();
  // 다시 붙은 뒤 sync로 큐브 6개를 다시 받는다
  await until(
    () => store.get().pad.session === "up" && pad.cubes().length === 6 && store.get().cubes[0]!.xy?.[0] === 40,
    3000,
  );
});

it("도크에 둔 채 배터리만 바꿔도 core 스냅샷의 docked가 남는다", async () => {
  sim.ops.dock("A2:F0", true);
  await until(() => store.get().cubes[0]!.docked === true);
  sim.ops.battery("A2:F0", 40);
  await until(() => store.get().cubes[0]!.battPct === 40);
  expect(store.get().cubes[0]).toMatchObject({ docked: true, charging: true });
});

it("살짝 든 동안 다른 큐브의 무선을 끄고 켜도 core는 살짝 뜸으로 둔다", async () => {
  sim.ops.cube("A2:F1", [150, 60]);
  await until(() => store.get().cubes[1]!.xy?.[0] === 150);
  sim.ops.lift("A2:F1");
  await until(() => store.get().cubes[1]!.state === "lifted");
  sim.ops.link("A2:F2", "down");
  await until(() => store.get().cubes[2]!.link === "down");
  expect(store.get().cubes[1]).toMatchObject({ state: "lifted", xy: [150, 60] });
  sim.ops.link("A2:F2", "up");
  await until(() => store.get().cubes[2]!.link === "up");
  expect(store.get().cubes[1]!.state).toBe("lifted");
  sim.ops.cube("A2:F1", [150, 60]); // 다시 놓아 3초 타이머를 지운다
  await until(() => store.get().cubes[1]!.state !== "lifted");
});

it("무선이 끊긴 큐브를 도크에 두어도 core에는 끊긴 채로 남는다", async () => {
  sim.ops.cube("A2:F4", [100, 60]);
  await until(() => store.get().cubes[4]!.xy?.[0] === 100);
  sim.ops.link("A2:F4", "down");
  await until(() => store.get().cubes[4]!.link === "down");
  sim.ops.dock("A2:F4", true);
  await until(() => store.get().cubes[4]!.docked === true);
  expect(store.get().cubes[4]!.link).toBe("down");
  expect(sim.ops.state()[4]!.link).toBe("down");
});

it("잠듦 · 저전압을 켜면 core에서 끊기고, 끄면 다시 연결로 돌아온다", async () => {
  for (const flag of ["asleep", "lowVolt"] as const) {
    sim.ops[flag]("A2:F3", true);
    await until(() => store.get().cubes[3]!.link === "down");
    expect(store.get().cubes[3]!.downReason).toBe(flag === "asleep" ? "sleep" : "lowVolt");
    sim.ops[flag]("A2:F3", false);
    await until(() => store.get().cubes[3]!.link === "up");
  }
});
