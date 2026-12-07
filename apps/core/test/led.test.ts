import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_FRAMES, type LedPic, type UsageDraft } from "@cubespace/protocol";
import { createApi, type Side } from "../src/api";
import { seedDev } from "../src/seed";
import { createStore } from "../src/store";
import { anyDir, noAccount, defaultLibrary, noCloud, noSkills } from "./rig";

const side: Side = {
  padCubes: () => [],
  tryPair() {},
  find: () => false,
  command() {},
  skills: noSkills,
  account: noAccount,
  isDir: anyDir,
  cloud: noCloud,
  library: defaultLibrary,
};

const pic: LedPic = { loop: false, palette: ["#FF0000"], frames: [{ ms: 100, px: Array<number>(64).fill(1) }] };
const bad = { loop: false, palette: [], frames: [] } as unknown as LedPic;

const draft = (led?: LedPic): UsageDraft => ({
  name: "그림 프리셋",
  purpose: "",
  frame: "dev",
  priorities: ["꼼꼼함"],
  flags: [],
  stages: DEFAULT_FRAMES[0]!.stages.map(({ key, title, access }) => ({
    key,
    title,
    access,
    tasks: ["할 일"],
    skills: [],
  })),
  ...(led ? { led } : {}),
});

let store: ReturnType<typeof createStore>;
let api: ReturnType<typeof createApi>;
beforeEach(() => {
  store = createStore();
  seedDev(store);
  api = createApi(store, side);
});

describe("LED 그림 API", () => {
  it("setScenePic: 저장 장면이 아니면 '없는 장면', 그림이 틀리면 '그림 모양이 틀림'으로 거절", async () => {
    await expect(api.setScenePic(0, pic)).rejects.toThrow("없는 장면");
    await expect(api.setScenePic(255, pic)).rejects.toThrow("없는 장면");
    await expect(api.setScenePic(6, bad)).rejects.toThrow("그림 모양이 틀림");
  });

  it("setScenePic(6, pic) 뒤 led.scenes[6], null이면 지운다", async () => {
    await api.setScenePic(6, pic);
    expect(store.get().led.scenes[6]).toEqual(pic);
    await api.setScenePic(6, null);
    expect(store.get().led.scenes[6]).toBeUndefined();
  });

  it("setAppPic: 빈 이름은 '앱 이름이 비어 있음', 아니면 led.apps에 넣고 null이면 지운다", async () => {
    await expect(api.setAppPic("  ", pic)).rejects.toThrow("앱 이름이 비어 있음");
    await expect(api.setAppPic("code.exe", bad)).rejects.toThrow("그림 모양이 틀림");
    await api.setAppPic("code.exe", pic);
    expect(store.get().led.apps["code.exe"]).toEqual(pic);
    await api.setAppPic("code.exe", null);
    expect(store.get().led.apps["code.exe"]).toBeUndefined();
  });

  it("resendScenes는 모든 큐브의 sentScenes를 undefined로, 올리기 실패 표시도 지운다", async () => {
    store.change((s) => {
      for (const c of s.cubes) c.sentScenes = { 6: 1 };
      s.ledSync = [
        { cubeId: "A2:F0", scene: 255, state: "failed", code: 100 },
        { cubeId: "A2:F1", scene: 6, state: "ok" },
        { cubeId: "A2:F1", scene: 0, state: "sending" },
      ];
    });
    await api.resendScenes();
    expect(store.get().cubes.length).toBeGreaterThan(0);
    expect(store.get().cubes.every((c) => c.sentScenes === undefined)).toBe(true);
    expect(store.get().ledSync).toEqual([
      { cubeId: "A2:F1", scene: 6, state: "ok" },
      { cubeId: "A2:F1", scene: 0, state: "sending" },
    ]);
  });

  it("saveUsage는 초안의 led를 프리셋에 옮기고, 틀린 그림이면 '그림 모양이 틀림'", async () => {
    const id = await api.saveUsage(draft(pic));
    expect(store.get().usages.find((u) => u.id === id)?.led).toEqual(pic);
    await expect(api.saveUsage(draft(bad))).rejects.toThrow("그림 모양이 틀림");
  });
});
