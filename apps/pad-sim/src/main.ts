import { app, BrowserWindow, ipcMain } from "electron";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pipePath } from "@cubespace/protocol/pipe";
import type { DialLevel, Xy } from "@cubespace/protocol";
import { startFakeWin } from "./fakeWin";
import type { SimState } from "./preload";
import { startSim } from "./sim";

// 시뮬레이터 main. 가상 패드(pad pipe)와 가짜 창(win pipe)을 열고 화면과 IPC로 잇는다.
// 앱(pnpm dev)과 순서 없이 pnpm sim으로 켠다. core가 따로 붙으러 온다.

// 가짜 창을 처음부터 켤지: Windows와, Mac 창 프로그램이 빌드돼 있는 Mac은 진짜가 있으니 끈다
export const fakeWinDefault = (platform: NodeJS.Platform, macDriverBuilt: boolean): boolean =>
  platform === "win32" ? false : platform === "darwin" ? !macDriverBuilt : true;

const lines: string[] = [];
let push = () => {};

// 기록 한 줄: 시:분:초 + 보낸 것
function note(m: string) {
  lines.push(`${new Date().toTimeString().slice(0, 8)} ${m}`);
  if (lines.length > 30) lines.shift();
  push();
}

void app.whenReady().then(async () => {
  let finding: string | null = null;
  let findTimer: NodeJS.Timeout | undefined;
  const sim = await startSim(pipePath("pad"), note, {
    onFind(id) {
      finding = id;
      clearTimeout(findTimer);
      findTimer = setTimeout(() => {
        finding = null;
        push();
      }, 2000);
      push();
    },
    onChange: () => push(),
  });
  const fake = await startFakeWin(pipePath("win"), () => push(), { note });
  // 저장소는 dist/main.cjs 기준 apps/pad-sim/dist의 세 단계 위
  const macDriver = join(__dirname, "../../../drivers/mac-driver/bin/MacDriver");
  if (fakeWinDefault(process.platform, existsSync(macDriver))) await fake.enable(true);

  const state = (): SimState => ({
    cubes: sim.ops.state(),
    padOn: sim.ops.padIsOn(),
    coreConnected: sim.ops.coreConnected(),
    dockPower: sim.ops.dockPowerIsOn(),
    finding,
    live: sim.ops.state().map((c) => sim.ops.live(c.id)),
    win: { enabled: fake.enabled(), windows: fake.windows(), layout: fake.layout() },
    log: [...lines],
  });

  const on = <A extends unknown[]>(name: string, fn: (...a: A) => unknown) =>
    ipcMain.handle(`sim:${name}`, (_, ...a) => fn(...(a as A)));
  on("state", state);
  on("cube", (id: string, xy: Xy | null) => {
    sim.ops.cube(id, xy);
    note(`cube ${id} → ${xy ? xy.join(", ") : "패드 밖"}`);
  });
  on("dial", (id: string, level: DialLevel) => {
    sim.ops.dial(id, level);
    note(`dial ${id} → ${level}`);
  });
  on("tap", (id: string, n: 1 | 2 | 3) => {
    sim.ops.tap(id, n);
    note(`${n === 1 ? "tap1" : n === 2 ? "tap" : "tap3"} ${id}`);
  });
  on("padButton", () => {
    sim.ops.padButton();
    note("padButton → 모니터 바꾸기");
  });
  on("lowVolt", (id: string, v: boolean) => {
    sim.ops.lowVolt(id, v);
    note(`diag ${id} → 저전압 ${v ? "켬" : "끔"}`);
  });
  on("asleep", (id: string, v: boolean) => {
    sim.ops.asleep(id, v);
    note(`diag ${id} → 잠듦 ${v ? "켬" : "끔"}`);
  });
  on("link", (id: string, link: "up" | "down") => {
    sim.ops.link(id, link);
    note(`sync ${id} → ${link}`);
  });
  on("lift", (id: string) => {
    sim.ops.lift(id);
    note(`lift ${id} → 살짝 들기`);
  });
  on("dock", (id: string, v: boolean) => {
    sim.ops.dock(id, v);
    note(`dock ${id} → ${v ? "도크에 두기" : "도크에서 빼기"}`);
  });
  on("dockPower", (v: boolean) => {
    sim.ops.dockPower(v);
    note(`dock 전원 → ${v ? "켬" : "끔"}`);
  });
  on("battery", (id: string, pct: number) => {
    sim.ops.battery(id, pct);
    note(`diag ${id} → ${pct}%`);
  });
  on("pad", async (v: boolean) => {
    if (v) await sim.ops.padOn();
    else sim.ops.padOff();
    note(v ? "패드 다시 연결" : "패드 끊기");
  });
  on("winEnable", async (v: boolean) => {
    await fake.enable(v);
    if (fake.enabled() === v) note(v ? "가짜 창 켜기" : "가짜 창 끄기"); // 진짜가 돌고 있어 못 켠 때는 fakeWin이 알렸다
  });
  on("winAdd", (exe: string) => {
    fake.add(exe);
    note(`windowOpened ${exe}`);
  });
  on("winClose", (hwnd: string) => {
    fake.close(hwnd);
    note(`windowClosed ${hwnd}`);
  });
  on("winNoResponse", (hwnd: string, v: boolean) => fake.setNoResponse(hwnd, v));

  const win = new BrowserWindow({
    width: 1180,
    height: 760,
    title: "CUBE SPACE 시뮬레이터",
    webPreferences: { preload: join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true },
  });
  // 창을 닫은 뒤 끊김 기록이 와도 보내지 않는다
  push = () => {
    if (!win.isDestroyed()) win.webContents.send("sim:state", state());
  };
  void win.loadFile(join(__dirname, "renderer/index.html"));

  // 트레이 없이, 창을 닫으면 끝난다
  app.on("window-all-closed", () => {
    sim.close();
    fake.stop();
    app.quit();
  });
});
