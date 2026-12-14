import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { WindowCommand } from "@cubespace/protocol";
import { pipePath } from "@cubespace/protocol/pipe";
import { createAccount } from "./account";
import { openAiArchive } from "./aiArchive";
import { prepareAiFiles } from "./aiAttachments";
import { askCodex } from "./askCodex";
import { createAiFollow } from "./aiFollow";
import { suggestCodex } from "./suggestCodex";
import { cachedAiModels, listAiModels } from "./aiModels";
import { createAiExec } from "./aiExec";
import { createApi } from "./api";
import { findCodex, killAllCodex, openCodex } from "./codex";
import { createCloud } from "./cloud";
import { createLibrary } from "./library";
import { createPadLink } from "./padLink";
import { attachNotices } from "./notice";
import { createPresetAssistant } from "./presetAssistant";
import { attachPersist, loadFwHistory, saveFwHistory } from "./persist";
import { createFirmwareWatch } from "./firmware";
import { attachAiRun } from "./aiRun";
import { attachPicker } from "./picker";
import { createSkills } from "./skills";
import { runtimeCloudUrl } from "./runtimeCloud";
import { seedDev, seedUsages } from "./seed";
import { serveClients } from "./server";
import { createStore } from "./store";
import { supervise } from "./supervisor";
import { startBrowserIcons } from "./browserIcons";
import { createWinLink } from "./winLink";
import { createDiag } from "./diag";

// core 시작점. 쓰는 법: core [--win <WinDriver.exe>] [--pad <패드 프로그램>] [--data <폴더>] [--cloud-config <HTTPS 주소 파일>] [--codex <Codex 실행 파일>] [--dev-seed]
// 하위 프로그램을 주지 않으면 띄우지 않고 그 pipe에 붙기만 한다. --codex가 없으면 PATH의 codex를 쓴다.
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
  const diag = createDiag(); // 설정 > 테스트의 지연 측정
  const data = arg("data");
  const restored = data ? attachPersist(store, data) : false;
  // 읽을 수 있는 저장 파일이 있으면 그 내용을 빈 목록까지 그대로 쓴다(등록 해제한 견본 큐브 · 지운 프리셋이 살아나지 않게)
  if (process.argv.includes("--dev-seed") && !restored) {
    seedDev(store);
    seedUsages(store);
  }
  const cloudConfig = arg("cloud-config");
  const url = runtimeCloudUrl(cloudConfig, process.env.CUBESPACE_CLOUD_URL);
  if ((cloudConfig || process.env.CUBESPACE_CLOUD_URL) && !url) log("클라우드 주소를 사용할 수 없어 꺼짐"); // 주소는 적지 않는다
  const library = createLibrary({ store, dataDir: data, url, log: console.log });
  const cloud = createCloud({
    url,
    dataDir: data,
    store,
    library,
    fetch,
    log: console.log,
  });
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
        library: library.current,
      })
    : null;
  skills?.refresh();
  // 새 판이 올 때: 철회된 사본을 지우고 판이 오른 사본을 다시 받는다(시작할 때는 아래, 하나만 도는 게 확인된 뒤)
  if (skills) {
    library.onChange(() => void skills.update());
  }
  // 계정 · AI 실행도 저장 폴더가 있을 때만 된다. Codex 설정 폴더는 그 안의 앱 전용 폴더다(Codex는 없는 폴더를 받지 않는다)
  const codex = findCodex({ path: arg("codex"), platform: process.platform, env: process.env, exists: existsSync });
  const open = () => {
    const home = join(data!, "codex-home");
    mkdirSync(home, { recursive: true });
    return openCodex({ cmd: codex, home });
  };
  const account = data ? createAccount({ store, open }) : null;
  // 저장 폴더가 없으면 지금처럼 견본 걸음으로 돈다
  let archive: ReturnType<typeof openAiArchive> | undefined;
  const exec = data
    ? createAiExec({
        store,
        dataDir: data,
        open,
        stageResult: (id, at, result) => archive?.stageResult(id, at, result),
        frames: () => library.current().frames,
        skillVersion: (id) => skills?.installedVersion(id) ?? null,
      })
    : undefined;
  // 큐브 펌웨어 빌드 감시(설정 > 기기의 펌웨어 저장소). 보통 파일만 보고 읽기만 한다
  const firmware = createFirmwareWatch({
    stat: (p) => {
      const st = statSync(p, { throwIfNoEntry: false });
      return st?.isFile() ? { mtimeMs: st.mtimeMs, size: st.size } : null;
    },
    read: (p) => readFileSync(p),
    onChange: (f) =>
      store.change((s) => {
        if (f) s.firmware = f;
        else delete s.firmware;
      }),
    history: data ? { load: () => loadFwHistory(data), save: (h) => saveFwHistory(data, h) } : undefined,
  });
  const watchDir = () => firmware.setDir(store.get().settings.prefs.firmwareDir);
  watchDir();
  store.subscribe(watchDir);
  // api와 링크가 서로를 쓴다. Side 함수는 나중에 불리므로 아래 pad · win을 써도 된다
  const api = createApi(store, {
    get archive() {
      return archive;
    },
    prepareQuestionFiles: data ? (dir, files) => prepareAiFiles(data, dir, files) : undefined,
    question: data ? (ai, text, files) => askCodex(open, ai, text, files) : undefined,
    prepareAttachments: exec?.prepareAttachments,
    listAiModels: data
      ? cachedAiModels(async () => {
          const codex = await open();
          try {
            return await listAiModels(codex);
          } finally {
            codex.close();
          }
        })
      : undefined,
    assistant: createPresetAssistant(cloud, () => store.get().defaultGuide?.body),
    discovered: (cubes) => pad.discovered(cubes),
    rescan: () => pad.rescan(),
    tryPair: () => pad.tryPair(),
    find: (mac4) => pad.find(mac4),
    command: (hwnd, cmd) => win.command(hwnd, cmd),
    skills: skills ?? {
      install: () => Promise.reject(new Error("지금은 받을 수 없어요")),
      importLocal: () => 0,
    },
    account: account ?? {
      connect: () => Promise.reject(new Error("지금은 쓸 수 없어요")),
      disconnect: () => Promise.reject(new Error("지금은 쓸 수 없어요")),
    },
    isDir: (p) => {
      try {
        return isAbsolute(p) && statSync(p).isDirectory();
      } catch {
        return false;
      }
    },
    cloud,
    library: library.current,
    getDiag: () => diag.get(),
    setTest: (t) => pad.setTest(t),
    firmware: () => firmware.image(),
    updateCubes: (ids) => pad.updateCubes(ids),
  });
  const side = { command: (h: string, c: WindowCommand) => win.command(h, c) };
  const pad = createPadLink(store, { ...side, geometry: () => win.geometry(), diag, firmware: () => firmware.image() });
  const win = createWinLink(store, log, {
    diag,
    resolveTab: (app, title, windows) => browserIcons.resolve(app, title, windows),
  });
  win.onGeometry(() => pad.redraw());
  attachPicker(store, (h) => win.command(h, "minOnly"));
  attachNotices(store);
  attachAiRun(store, exec);
  // 기록은 단일 인스턴스 확인 뒤에 열리므로 그 전에는 비어 있는 것으로 본다
  createAiFollow({
    store,
    archive: {
      latest: (mac4) => archive?.latest(mac4),
      suggest: (id, list) => archive?.suggest(id, list),
      conversation: (id) => archive!.conversation(id),
    },
    start: (slot, item) => api.sendQueuedAi(slot, item.id),
    suggest: data ? (ai, earlier) => suggestCodex(open, ai, earlier) : undefined,
  });

  let children: { stop(): void }[] = [];
  const shutdown = () => {
    log("종료");
    browserIcons.stop();
    cloud.stop();
    for (const c of children) c.stop();
    account?.stop(); // 띄워 둔 Codex를 바로 죽인다(아래 exit 뒤에는 기다릴 수 없다)
    // 종료 중인 작업은 다음 시작에서 실행 중단으로 복구한다.
    archive?.flush();
    archive = undefined;
    exec?.stopAll();
    killAllCodex(); // 위 둘이 아직 받지 못한 초기화 중의 자식까지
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
  // 하나만 도는 게 확인된 뒤에 Codex · 하위 프로그램을 띄운다(물러나는 core는 띄우지 않는다)
  if (data) archive = openAiArchive(data);
  void account?.refresh();
  void skills?.update(); // 공유 저장 폴더의 스킬 사본도 물러나는 core는 건드리지 않는다
  const browserIcons = startBrowserIcons(() => win.refreshIcons());
  cloud.start();
  // 빌드 감시는 해시 기록을 쓰므로 하나만 도는 게 확인된 뒤에. 폴더를 바꾸면 늦어도 0.5 s 안에 다시 본다(같은 폴더는 2 s마다)
  setInterval(() => firmware.poll(Date.now()), 500).unref();
  children = [
    supervise({
      name: "win",
      pipe: pipePath("win"),
      ...command(arg("win")),
      onConn: (c) => void win.attach(c),
      onRtt: (ms) => diag.add("winPipe", ms),
      log,
    }),
    supervise({
      name: "pad",
      pipe: pipePath("pad"),
      ...command(arg("pad")),
      waitForDevice: true,
      onConn: (c) => {
        diag.clear(["padPipe", "usb"]); // 새 패드 연결은 앞 측정을 잇지 않는다
        pad.attach(c);
      },
      onRtt: (ms) => diag.add("padPipe", ms),
      log,
    }),
  ];

  log(`준비됨 ${pipePath("core")}`);
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void main();
