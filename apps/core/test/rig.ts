import type { Cube, ItemResult, Snapshot, WindowId, LayoutItem, WinInfo, WindowCommand } from "@cubespace/protocol";
import { createApi, type Side } from "../src/api";
import { bindWindow } from "../src/bind";
import type { AiExec } from "../src/aiExec";
import { attachAiRun } from "../src/aiRun";
import { CloudFail } from "../src/cloud";
import { DEFAULT_LIBRARY } from "../src/library";
import { attachNotices } from "../src/notice";
import { createPadLink } from "../src/padLink";
import type { DiagStore } from "../src/diag";
import { attachPicker } from "../src/picker";
import { seedDev, seedUsages } from "../src/seed";
import { createStore, relayout, type Store } from "../src/store";
import { createWinLink } from "../src/winLink";
import { fakeConn } from "./fakeConn";

export const noSkills: Side["skills"] = { install: () => Promise.resolve(), importLocal: () => 0 };
export const noAccount: Side["account"] = { connect: () => Promise.resolve(""), disconnect: () => Promise.resolve() };
export const noCloud: Side["cloud"] = {
  on: false,
  syncSkillLikes: async () => null,
  draft: () => Promise.reject(new CloudFail("off")),
  feedback() {},
  share: () => false,
  setShare() {},
  syncLibrary: () => Promise.resolve(),
};
export const defaultLibrary: Side["library"] = () => DEFAULT_LIBRARY;
// 시험 판 준비용 묶기: 이미 자리를 잡은 큐브처럼 3 × 3 고르기 대기 없이 묶는다. 고르기는 pick.test.ts가 따로 본다
export function bindPlaced(s: Snapshot, c: Cube, id: WindowId): void {
  bindWindow(s, c, id);
  delete c.pick;
  delete c.pickFrom;
}
// 놓아서 묶은 큐브들이 3 × 3 고르기를 마친 것으로 친다(pick을 지우고 배치를 다시 계산). 고르기 흐름은 pick 시험이 따로 본다
export function settle(store: Store): void {
  store.change((s) => {
    for (const c of s.cubes) {
      delete c.pick;
      delete c.pickZone;
      delete c.pickFrom;
    }
    relayout(s);
  });
}
export const anyDir: Side["isDir"] = () => true; // 작업 폴더는 늘 있는 것으로 본다

// store · api · 두 링크 · 고르기를 index.ts처럼 잇는다. 창 명령은 calls에도 남긴다.
// exec를 주면 같은 store로 만든 AI 실행기를 붙이고, 없으면 견본 걸음이다
export function setup(
  o: {
    archive?: Side["archive"];
    question?: Side["question"];
    prepareQuestionFiles?: Side["prepareQuestionFiles"];
    isDir?: Side["isDir"];
    cloud?: Side["cloud"];
    library?: Side["library"];
    exec?: (store: Store) => AiExec;
    listAiModels?: Side["listAiModels"];
    slowMs?: number;
    diag?: DiagStore;
  } = {},
) {
  const store = createStore();
  const exec = o.exec?.(store);
  const calls: string[] = [];
  const command: Side["command"] = (hwnd, cmd) => (calls.push(`${cmd} ${hwnd}`), win.command(hwnd, cmd));
  const api = createApi(store, {
    prepareAttachments: exec?.prepareAttachments,
    listAiModels: o.listAiModels,
    discovered: (cubes) => pad.discovered(cubes),
    rescan: () => pad.rescan(),
    tryPair: () => pad.tryPair(),
    find: (mac4) => pad.find(mac4),
    command,
    archive: o.archive,
    question: o.question,
    prepareQuestionFiles: o.prepareQuestionFiles,
    skills: noSkills,
    account: noAccount,
    isDir: o.isDir ?? anyDir,
    cloud: o.cloud ?? noCloud,
    library: o.library ?? defaultLibrary,
  });
  const pad = createPadLink(store, { command, geometry: () => win.geometry(), diag: o.diag });
  const win = createWinLink(store, undefined, { slowMs: o.slowMs, diag: o.diag });
  win.onGeometry(() => pad.redraw());
  attachPicker(store, (h) => command(h, "minOnly"));
  attachNotices(store);
  attachAiRun(store, exec);
  return { store, api, pad, win, calls };
}

// seedDev의 큐브 mac4
export const A = "A2:F0";
export const B = "A2:F1";
export const C_OFF_PAD = "A2:F2";
export const D_DOWN = "A2:F3";

const info = (hwnd: string, exe: string, more: Partial<WinInfo> = {}): WinInfo => ({
  hwnd,
  exe,
  title: `제목 ${hwnd}`,
  minimized: false,
  elevated: false,
  top: false,
  rect: [0, 0, 1, 1],
  z: 0,
  ...more,
});

type Sent = {
  applyLayout: { monitor: number; items: LayoutItem[] };
  command: { hwnd: string; cmd: WindowCommand; monitor: number };
};

// 고르기 · 들기 시험 판. 큐브 A(w1) · B(w2)는 패드 위 창 모드, C는 켜진 채 패드 밖, D는 패드 위지만 무선 끊김.
// 창은 w1 · w2 · w3(메모장) · w4(최소화) · w5(관리자 권한) · w6(응답 없음). 용도는 견본(u1 웹 앱 개발, u2 강의 슬라이드 …)
// ChatGPT 계정은 연결됐고 작업 폴더는 정해 두었다(AI 작업을 바로 시킬 수 있게)
// over로 창마다 자리 · 앞뒤 같은 값을 바꾼다(기본은 모두 화면 전체, 맨 앞)
export async function rig(over: Record<string, Partial<WinInfo>> = {}, o: Parameters<typeof setup>[0] = {}) {
  const { store, api, pad, win } = setup(o);
  seedDev(store);
  seedUsages(store);
  store.change((s) => {
    s.account = { state: "on", plan: "plus" };
    s.settings.prefs.workDir = "/work";
  });
  const p = fakeConn();
  pad.attach(p.conn);
  p.emit("hello", { role: "pad", padId: "p1", fw: "a1b2" });
  p.emit("sync", {
    cubes: [
      { id: A, xy: [40, 60], link: "up", battPct: 80 },
      { id: B, xy: [150, 60], link: "up", battPct: 80 },
      { id: C_OFF_PAD, xy: null, link: "up", battPct: 80 },
      { id: D_DOWN, xy: [100, 100], link: "down", battPct: null },
    ],
  });
  const w = fakeConn((type, payload) =>
    type === "listMonitors"
      ? [{ no: 1, primary: true, work: [0, 0, 1920, 1040] }]
      : type === "listWindows"
        ? [
            info("w1", "code.exe", over.w1),
            info("w2", "chrome.exe", over.w2),
            info("w3", "notepad.exe", over.w3),
            info("w4", "mspaint.exe", { minimized: true, ...over.w4 }),
            info("w5", "taskmgr.exe", { elevated: true, ...over.w5 }),
            info("w6", "explorer.exe", over.w6),
          ]
        : type === "applyLayout"
          ? (payload as Sent["applyLayout"]).items.map((i): ItemResult => ({ hwnd: i.hwnd, ok: true }))
          : null,
  );
  await win.attach(w.conn);
  store.change((s) => {
    bindPlaced(s, s.cubes[0]!, "w1");
    bindPlaced(s, s.cubes[1]!, "w2");
    s.windows.find((x) => x.id === "w6")!.status = "noResponse";
  });
  return {
    store,
    api,
    link: pad,
    pad: {
      send: p.emit,
      close: () => p.conn.close(),
      sent: (type: string) => p.sent.filter((x) => x.type === type).map((x) => x.payload),
    },
    win: {
      send: w.emit,
      sent: <K extends keyof Sent>(type: K) => w.sent.filter((x) => x.type === type).map((x) => x.payload as Sent[K]),
    },
    cube: (id: string) => store.get().cubes.find((c) => c.mac4 === id)!,
  };
}
