import { createHash } from "node:crypto";
import {
  buildStages,
  draftFromSample,
  filterSettings,
  NAME_MAX,
  pruneSettings,
  stagesMatchFrame,
  type BattLevel,
  type Cube,
  type CubeSpaceApi,
  type PadCube,
  type Slot,
  type Snapshot,
  type Usage,
  type WindowCommand,
} from "@cubespace/protocol";
import { prune } from "./picker";
import type { Store } from "./store";

// 화면 API의 core 쪽 구현. 규칙은 client 가짜 API(renderer/dev/fakeApi.ts)와 같다.
// 창 영역(layout)은 store가 큐브 자리로 다시 계산하므로 여기서는 고치지 않는다.

// 패드 · 창 프로그램에 시킬 일(연결이 없으면 아무 일도 하지 않는다)
export type Side = {
  padCubes(): PadCube[]; // 패드가 아는 큐브(등록 여부와 상관없이)
  tryPair(): void; // 장치 추가 중이면 확인점 위 미등록 큐브 하나를 등록한다(padLink)
  command(hwnd: string, cmd: WindowCommand): void;
};

export const battLevel = (pct: number | null): BattLevel =>
  pct === null || pct > 30 ? "ok" : pct > 10 ? "low30" : "low10";

export const sha256 = (md: string) => createHash("sha256").update(md).digest("hex");

export function createApi(store: Store, side: Side): CubeSpaceApi {
  function change(slot: Slot, fn: (s: Snapshot, c: Cube) => void) {
    if (!store.get().cubes.some((x) => x.slot === slot)) return Promise.reject(new Error(`슬롯 ${slot}에 큐브 없음`));
    store.change((s) =>
      fn(
        s,
        s.cubes.find((x) => x.slot === slot)!,
      ),
    );
    return Promise.resolve();
  }
  const done = (fn: () => void) => {
    fn();
    return Promise.resolve();
  };

  return {
    getSnapshot: () => Promise.resolve(store.get()),
    onSnapshot: (listener) => store.subscribe((s) => listener(s)),
    setMode: (slot, mode) => change(slot, (_, c) => (c.mode = mode)),
    draftUsage: (purpose) => Promise.resolve(draftFromSample(purpose)),
    saveUsage(draft, id) {
      const name = draft.name.trim().slice(0, NAME_MAX) || "이름 없는 프리셋";
      const s0 = store.get();
      if (id !== undefined && !s0.usages.some((u) => u.id === id))
        return Promise.reject(new Error("없는 프리셋이에요"));
      if (s0.usages.some((u) => u.name === name && u.id !== id))
        return Promise.reject(new Error("같은 이름의 프리셋이 있어요. 이름을 바꿔 주세요"));
      if (!stagesMatchFrame(draft)) return Promise.reject(new Error("과정이 틀과 달라요"));
      const stages = buildStages(draft).map((x) => ({ ...x, sha256: sha256(x.md) }));
      let saved = id ?? "";
      store.change((s) => {
        const old = s.usages.find((u) => u.id === id);
        let n = s.usages.length + 1;
        while (s.usages.some((u) => u.id === `u${n}`)) n++;
        saved = old?.id ?? `u${n}`;
        const next: Usage = {
          ...draft,
          name,
          stages,
          id: saved,
          version: (old?.version ?? 0) + 1,
          savedAt: Date.now(),
        };
        if (old) s.usages[s.usages.indexOf(old)] = next;
        else s.usages.push(next);
        // 틀이 바뀌어 사라진 과정을 가리키는 줄을 뺀다
        for (const c of s.cubes) pruneSettings(s.usages, c);
        prune(s, Date.now());
      });
      return Promise.resolve(saved);
    },
    deleteUsage: (id) =>
      done(() =>
        store.change((s) => {
          if (!s.usages.some((u) => u.id === id)) return;
          s.usages = s.usages.filter((u) => u.id !== id);
          for (const c of s.cubes) pruneSettings(s.usages, c);
          prune(s, Date.now());
        }),
      ),
    addCubeSetting(slot, setting) {
      const u = store.get().usages.find((x) => x.id === setting.usage);
      if (!u || (setting.stage !== "all" && !u.stages.some((x) => x.key === setting.stage)))
        return Promise.reject(new Error("없는 용도나 단계예요"));
      return change(slot, (s, c) => {
        if (!c.settings.some((x) => x.usage === setting.usage && x.stage === setting.stage))
          c.settings.push({ ...setting });
        prune(s, Date.now());
      });
    },
    removeCubeSetting: (slot, usage) =>
      change(slot, (s, c) => {
        filterSettings(c, (x) => x.usage !== usage);
        prune(s, Date.now());
      }),
    setMonitor: (no) => done(() => store.change((s) => (s.monitor.no = no))),
    setRules: (patch) =>
      done(() =>
        store.change((s) => {
          Object.assign(s.settings.rules, patch);
          prune(s, Date.now()); // 묶지 않을 앱 · 항상 위 규칙이 바뀌면 고르기 후보도 바뀐다
        }),
      ),
    setPrefs: (patch) => done(() => store.change((s) => Object.assign(s.settings.prefs, patch))),
    // 장치 추가: 켜진 미등록 큐브를 빈 슬롯 수까지 센다. 0이면 시작하지 않는다.
    // 등록은 padLink가 확인점에 올린 순서대로 한다. 이미 올려 둔 큐브가 있으면 바로 등록된다
    startPairing() {
      const s0 = store.get();
      const n = side.padCubes().filter((x) => x.link === "up" && !s0.cubes.some((c) => c.mac4 === x.id)).length;
      const total = Math.min(n, 6 - s0.cubes.length);
      store.change((s) => (s.pairing = total ? { total, done: [] } : null));
      side.tryPair();
      return Promise.resolve(total);
    },
    stopPairing: () => done(() => store.change((s) => (s.pairing = null))),
    unregisterCube: (slot) =>
      change(slot, (s, c) => {
        for (const w of s.windows) if (w.owner === c.name) w.owner = null;
        s.cubes = s.cubes.filter((x) => x !== c);
        prune(s, Date.now());
      }),
  };
}
