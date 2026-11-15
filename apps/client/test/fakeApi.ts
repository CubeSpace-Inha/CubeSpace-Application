import type { CubeSpaceApi } from "@cubespace/protocol";
import type { Cube, Slot, Snapshot, Usage } from "@cubespace/protocol";
import { OK } from "../src/renderer/dev/fixtures";

// 장치 없이 도는 가짜 API(테스트 대역). push로 새 상태를 보내면 구독한 화면이 바뀐다.
// 조작은 시안 pad-home.html의 swapWindow · swapAI 규칙으로 견본 상태만 바꾼다.
// 고르기(picker)는 큐브를 돌려야 core가 연다. 가짜는 열지 않아 늘 null이고, 그래서 core API의 고르기 정리(prune)도 없다.
export function createFakeApi(initial: Snapshot = OK) {
  let current = initial;
  const listeners = new Set<(s: Snapshot) => void>();

  function push(next: Snapshot) {
    current = next;
    for (const l of listeners) l(next);
  }

  // 복사본을 고쳐 push한다
  function change(slot: Slot, fn: (s: Snapshot, c: Cube) => void) {
    const s = structuredClone(current);
    const c = s.cubes.find((x) => x.slot === slot);
    if (!c) return Promise.reject(new Error(`슬롯 ${slot}에 큐브 없음`));
    fn(s, c);
    push(s);
    return Promise.resolve();
  }

  const api: CubeSpaceApi = {
    getSnapshot: () => Promise.resolve(current),
    onSnapshot(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setMode: (slot, mode) => change(slot, (_, c) => (c.mode = mode)),
    assignAi: (slot, id) =>
      change(slot, (s, c) => {
        const other = id && s.cubes.find((x) => x !== c && x.ai === id);
        if (other) other.ai = c.ai;
        c.ai = id;
      }),
    setAiChoices: (slot, ids) => change(slot, (_, c) => (c.aiChoices = [...ids])),
    saveUsage(draft) {
      const name = draft.name.trim().slice(0, 40);
      if (!name) return Promise.reject(new Error("묶음 이름을 적어 주세요"));
      if (!draft.stages.length) return Promise.reject(new Error("단계가 없어요"));
      const s = structuredClone(current);
      const old = s.usages.find((u) => u.name === name);
      let n = s.usages.length + 1;
      while (s.usages.some((u) => u.id === `u${n}`)) n++;
      const id = old?.id ?? `u${n}`;
      const stages = draft.stages.map((x) => ({ ...x, sha256: "test" }));
      const next: Usage = { ...draft, name, stages, id, version: (old?.version ?? 0) + 1, savedAt: Date.now() };
      if (old) s.usages[s.usages.indexOf(old)] = next;
      else s.usages.push(next);
      // 틀이 바뀌어 사라진 단계를 가리키는 세팅을 뺀다
      for (const c of s.cubes) {
        c.settings = c.settings.filter(
          (x) => x.usage !== id || x.stage === "all" || stages.some((y) => y.key === x.stage),
        );
        c.current = Math.min(c.current, Math.max(0, c.settings.length - 1));
      }
      push(s);
      return Promise.resolve(id);
    },
    deleteUsage(id) {
      if (!current.usages.some((u) => u.id === id)) return Promise.resolve();
      const s = structuredClone(current);
      s.usages = s.usages.filter((u) => u.id !== id);
      for (const c of s.cubes) {
        c.settings = c.settings.filter((x) => x.usage !== id);
        c.current = Math.min(c.current, Math.max(0, c.settings.length - 1));
      }
      push(s);
      return Promise.resolve();
    },
    addCubeSetting(slot, setting) {
      const u = current.usages.find((x) => x.id === setting.usage);
      if (!u || (setting.stage !== "all" && !u.stages.some((x) => x.key === setting.stage)))
        return Promise.reject(new Error("없는 용도나 단계예요"));
      return change(slot, (_, c) => {
        if (!c.settings.some((x) => x.usage === setting.usage && x.stage === setting.stage))
          c.settings.push({ ...setting });
      });
    },
    setMonitor(no) {
      push({ ...current, monitor: { ...current.monitor, no } });
      return Promise.resolve();
    },
    setCubeSettings(slot, patch) {
      const s = structuredClone(current);
      const c = s.settings.cubes.find((x) => x.slot === slot);
      if (c) Object.assign(c, patch);
      else s.settings.cubes.push({ slot, fix: null, ...patch });
      push(s);
      return Promise.resolve();
    },
    setRules(patch) {
      push({
        ...current,
        settings: {
          ...current.settings,
          rules: { ...current.settings.rules, ...patch },
        },
      });
      return Promise.resolve();
    },
    // 장치 추가: 패드가 없으니 빈 슬롯 수만큼 센다. 등록(확인점에 올리기)은 테스트가 push로 흉내 낸다
    startPairing() {
      const total = 6 - current.cubes.length;
      push({ ...current, pairing: total ? { total, done: [] } : null });
      return Promise.resolve(total);
    },
    stopPairing() {
      push({ ...current, pairing: null });
      return Promise.resolve();
    },
    unregisterCube: (slot) =>
      change(slot, (s, c) => {
        for (const w of s.windows) if (w.owner === c.name) w.owner = null;
        s.cubes = s.cubes.filter((x) => x !== c);
      }),
  };

  return { api, push };
}
