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
  find(mac4: string): boolean; // 패드에 큐브 찾기를 보낸다. 패드가 붙어 있지 않으면 false
  command(hwnd: string, cmd: WindowCommand): void;
  skills: { install(id: string): Promise<void>; importLocal(): number }; // 스킬 받기 · 내 PC에서 불러오기(skills.ts)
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
  // 지운 프리셋의 id를 새 프리셋에 다시 주지 않는다(그 id로 남은 옛 초안이 새 프리셋을 덮지 않게).
  // 지금까지 본 가장 큰 번호(되살린 · 견본 프리셋 포함)에서 커지기만 한다
  let topId = 0;
  const seeIds = (usages: Usage[]) => {
    for (const u of usages) topId = Math.max(topId, Number(/^u(\d+)$/.exec(u.id)?.[1] ?? 0));
  };

  return {
    getSnapshot: () => Promise.resolve(store.get()),
    onSnapshot: (listener) => store.subscribe((s) => listener(s)),
    // 맡은 창은 묶임째 기억한다. AI로 가면 내리고, 창으로 오면 패드 위일 때 큐브를 다시 놓을 때처럼 올린다(applyLayout)
    setMode(slot, mode) {
      let hwnd = null as string | null;
      const result = change(slot, (s, c) => {
        if (c.mode === mode) return;
        c.mode = mode;
        if (s.picker?.slot === slot) s.picker = null; // 고르던 것은 바꾸지 않고 닫는다
        const w = s.windows.find((x) => x.id === c.window);
        if (mode === "ai" && w?.status === "linked") {
          w.status = "minimized";
          hwnd = w.id;
        } else if (mode === "window" && c.xy && (w?.status === "minimized" || w?.status === "noResponse")) {
          w.status = "linked";
        }
      });
      if (hwnd) side.command(hwnd, "minOnly");
      return result;
    },
    findCube(slot) {
      const c = store.get().cubes.find((x) => x.slot === slot);
      if (!c) return Promise.reject(new Error(`슬롯 ${slot}에 큐브 없음`));
      if (c.link === "down" || !side.find(c.mac4)) return Promise.reject(new Error("연결이 끊겨 있어 찾을 수 없어요"));
      return Promise.resolve();
    },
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
        seeIds(s.usages);
        saved = old?.id ?? `u${++topId}`;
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
          seeIds(s.usages);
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
    installSkill: (id) => side.skills.install(id),
    importLocalSkills: () => Promise.resolve(side.skills.importLocal()),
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
