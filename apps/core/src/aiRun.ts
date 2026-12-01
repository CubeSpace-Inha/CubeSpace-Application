import { clearAi, stepAi, type Slot, type Snapshot } from "@cubespace/protocol";
import type { Store } from "./store";

// 큐브의 AI 견본 작업을 걸음마다 진행하고, 생각 세기 고치기를 시간이 지나면 닫고, 조건을 잃은 작업을 지운다.
// 규칙은 protocol ai.ts, 여기는 타이머뿐이다(진짜 실행기가 붙으면 걸음 타이머만 실행기로 바뀐다).

export const AI_STEP_MS = 700; // 견본 한 걸음
export const EFFORT_EDIT_MS = 4000; // 마지막 세 번 두드림 · 세기 변경 뒤 고치기를 닫기까지

export function attachAiRun(store: Store) {
  const steps = new Map<Slot, ReturnType<typeof setTimeout>>();
  const edits = new Map<Slot, ReturnType<typeof setTimeout>>();

  const drop = (m: Map<Slot, ReturnType<typeof setTimeout>>, slot: Slot) => {
    clearTimeout(m.get(slot));
    m.delete(slot);
  };

  function sync(s: Snapshot, prev?: Snapshot) {
    // 패드에서 빠졌거나 연결이 끊겼거나 창 모드가 됐으면 작업과 고치기를 지운다. 고친 뒤의 알림이 나머지를 맞춘다
    if (s.cubes.some((c) => (c.ai || c.effortEdit) && !(c.mode === "ai" && c.xy && c.link === "up"))) {
      store.change((d) => {
        for (const c of d.cubes) if (!(c.mode === "ai" && c.xy && c.link === "up")) clearAi(c);
      });
      return;
    }
    const slots = new Set(s.cubes.map((c) => c.slot));
    for (const m of [steps, edits]) for (const slot of m.keys()) if (!slots.has(slot)) drop(m, slot);
    for (const c of s.cubes) {
      // 묻는 동안 · 끝난 뒤에는 걸음이 없다
      if (c.ai?.phase !== "run") drop(steps, c.slot);
      else if (!steps.has(c.slot))
        steps.set(
          c.slot,
          setTimeout(() => {
            steps.delete(c.slot);
            store.change((d) => {
              const x = d.cubes.find((y) => y.slot === c.slot);
              if (x) stepAi(d, x);
            });
          }, AI_STEP_MS),
        );
      if (!c.effortEdit) drop(edits, c.slot);
      else if (!edits.has(c.slot) || c.effort !== prev?.cubes.find((x) => x.slot === c.slot)?.effort) {
        drop(edits, c.slot);
        edits.set(
          c.slot,
          setTimeout(() => {
            edits.delete(c.slot);
            store.change((d) => void delete d.cubes.find((y) => y.slot === c.slot)?.effortEdit);
          }, EFFORT_EDIT_MS),
        );
      }
    }
  }

  sync(store.get());
  const off = store.subscribe(sync);
  return {
    stop() {
      off();
      for (const m of [steps, edits]) for (const t of m.values()) clearTimeout(t);
    },
  };
}
