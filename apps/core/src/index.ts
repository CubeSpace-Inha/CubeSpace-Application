import { homedir } from "node:os";
import type { WindowCommand } from "@cubespace/protocol";
import { pipePath } from "@cubespace/protocol/pipe";
import { createApi } from "./api";
import { createPadLink } from "./padLink";
import { attachNotices } from "./notice";
import { attachPersist } from "./persist";
import { attachAiRun } from "./aiRun";
import { attachPicker } from "./picker";
import { createSkills } from "./skills";
import { seedDev, seedUsages } from "./seed";
import { serveClients } from "./server";
import { createStore } from "./store";
import { supervise } from "./supervisor";
import { createWinLink } from "./winLink";

// core 시작점. 쓰는 법: core [--win <WinDriver.exe>] [--pad <패드 프로그램>] [--data <폴더>] [--dev-seed]
// 하위 프로그램을 주지 않으면 띄우지 않고 그 pipe에 붙기만 한다.
// Electron이 ELECTRON_RUN_AS_NODE=1로 띄운다. .cjs는 같은 실행 파일(process.execPath)로 띄운다.

const log = (m: string) => console.log(`[core] ${m}`);

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function command(path: string | undefined) {
  if (!path) return {};
  return /\.c?js$/.test(path) ? { cmd: process.execPath, args: [path] } : { cmd: path, args: [] };
}

async function main() {
  const store = createStore();
  const data = arg("data");
  const restored = data ? attachPersist(store, data) : false;
  // 읽을 수 있는 저장 파일이 있으면 그 내용을 빈 목록까지 그대로 쓴다(등록 해제한 견본 큐브 · 지운 프리셋이 살아나지 않게)
  if (process.argv.includes("--dev-seed") && !restored) {
    seedDev(store);
    seedUsages(store);
  }
  // 스킬 받기 · 불러오기는 저장 폴더가 있을 때만 된다
  const skills = data
    ? createSkills({
        dataDir: data,
        home: homedir(),
        fetchText: (u) =>
          fetch(u).then((r) => {
            if (!r.ok) throw new Error(String(r.status));
            return r.text();
          }),
        store,
      })
    : null;
  skills?.refresh();
  // api와 링크가 서로를 쓴다. Side 함수는 나중에 불리므로 아래 pad · win을 써도 된다
  const api = createApi(store, {
    padCubes: () => pad.cubes(),
    tryPair: () => pad.tryPair(),
    find: (mac4) => pad.find(mac4),
    command: (hwnd, cmd) => win.command(hwnd, cmd),
    skills: skills ?? {
      install: () => Promise.reject(new Error("지금은 받을 수 없어요")),
      importLocal: () => 0,
    },
  });
  const side = { command: (h: string, c: WindowCommand) => win.command(h, c) };
  const pad = createPadLink(store, { ...side, geometry: () => win.geometry() });
  const win = createWinLink(store, log);
  win.onGeometry(() => pad.redraw());
  attachPicker(store, (h) => win.command(h, "minOnly"));
  attachNotices(store);
  attachAiRun(store);

  let children: { stop(): void }[] = [];
  const shutdown = () => {
    log("종료");
    for (const c of children) c.stop();
    process.exit(0);
  };

  try {
    await serveClients(pipePath("core"), api, shutdown);
  } catch (e) {
    // 이미 다른 core가 떠 있다: 하나만 돈다
    if ((e as NodeJS.ErrnoException).code === "EADDRINUSE") {
      log("이미 실행 중");
      process.exit(0);
    }
    throw e;
  }
  // 하나만 도는 게 확인된 뒤에 하위 프로그램을 띄운다
  children = [
    supervise({
      name: "win",
      pipe: pipePath("win"),
      ...command(arg("win")),
      onConn: (c) => void win.attach(c),
      log,
    }),
    supervise({
      name: "pad",
      pipe: pipePath("pad"),
      ...command(arg("pad")),
      onConn: (c) => pad.attach(c),
      log,
    }),
  ];

  log(`준비됨 ${pipePath("core")}`);
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void main();
