import { contextBridge, ipcRenderer } from "electron";
import type { ApiMethod, CubeSpaceApi, Snapshot } from "@cubespace/protocol";
import type { ShellApi } from "../shell";
import { remoteMessage } from "./remoteMessage";

// renderer에 window.cubeSpace(화면 API)를 연다. 호출은 main을 거쳐 core로 간다.
// Record로 적어 두면 API에 메서드가 늘었을 때 여기서 타입 오류가 난다.
const METHODS: Record<ApiMethod, true> = {
  getSnapshot: true,
  setMode: true,
  findCube: true,
  rescanDevices: true,
  getDiag: true,
  setTest: true,
  findDevice: true,
  listAiModels: true,
  draftUsage: true,
  reviseUsage: true,
  reviewUsage: true,
  saveUsage: true,
  guideLibrary: true,
  setDefaultGuide: true,
  saveAiTemplate: true,
  deleteUsage: true,
  setPresetInRotation: true,
  addCubeSetting: true,
  selectCubePreset: true,
  setCubeWindow: true,
  removeCubeSetting: true,
  syncSkillLikes: true,
  setSkillBlocked: true,
  installSkill: true,
  importLocalSkills: true,
  setMonitor: true,
  setRules: true,
  setPrefs: true,
  setScenePic: true,
  setAppPic: true,
  resendScenes: true,
  startPairing: true,
  stopPairing: true,
  unregisterCube: true,
  startAi: true,
  listAiHistory: true,
  getAiHistory: true,
  listAiConversations: true,
  getAiConversation: true,
  deleteAiConversation: true,
  openAiConversation: true,
  queueAi: true,
  unqueueAi: true,
  sendQueuedAi: true,
  askAi: true,
  setAiProgression: true,
  stopAi: true,
  answerAi: true,
  resolveAiFile: true,
  readAiFile: true,
  existingAiFiles: true,
  connectAccount: true,
  disconnectAccount: true,
  sendFeedback: true,
  setShare: true,
};

const api = Object.fromEntries(
  Object.keys(METHODS).map((m) => [
    m,
    (...args: unknown[]) =>
      ipcRenderer.invoke("core:call", m, args).catch((e: Error) => {
        throw new Error(remoteMessage(e.message));
      }),
  ]),
) as Omit<CubeSpaceApi, "onSnapshot">;

contextBridge.exposeInMainWorld("cubeSpace", {
  ...api,
  onSnapshot(listener: (s: Snapshot) => void) {
    const fn = (_: unknown, s: Snapshot) => listener(s);
    ipcRenderer.on("core:snapshot", fn);
    return () => void ipcRenderer.off("core:snapshot", fn);
  },
} satisfies CubeSpaceApi);

// 앱 main이 맡는 일(폴더 고르기 · 본 창 열기)
let listeners = 0;
contextBridge.exposeInMainWorld("cubeShell", {
  closeAiWindow: () => ipcRenderer.send("ai-window:hide"),
  openAiWindow: (slot) => ipcRenderer.invoke("shell:openAiWindow", slot),
  pickFolder: () => ipcRenderer.invoke("shell:pickFolder"),
  openMain: (path) => ipcRenderer.invoke("shell:openMain", path),
  openAccess: () => ipcRenderer.invoke("shell:openAccess"),
  openLink: (url) => ipcRenderer.invoke("shell:openLink", url),
  // 열지 못한 이유(작업 폴더 밖 등)를 화면에 보이므로 core 호출처럼 main의 글만 넘긴다
  openAiFile: (runId, path) =>
    ipcRenderer.invoke("shell:openAiFile", runId, path).catch((e: Error) => {
      throw new Error(remoteMessage(e.message));
    }),
  onGo(listener) {
    const fn = (_: unknown, path: string) => listener(path);
    ipcRenderer.on("shell:go", fn);
    listeners++;
    // 듣기 시작한 뒤에 main에 알린다. 그 전에 온 경로는 답으로 받는다
    void (ipcRenderer.invoke("shell:ready") as Promise<string | null>).then((path) => {
      if (path) listener(path);
    });
    return () => {
      ipcRenderer.off("shell:go", fn);
      if (--listeners === 0) void ipcRenderer.invoke("shell:unready");
    };
  },
} satisfies ShellApi);
