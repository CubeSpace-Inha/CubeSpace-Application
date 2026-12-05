import { clearAi, stepAi, type AiPhase, type Cube, type Slot, type Snapshot } from "@cubespace/protocol";
import type { AiExec } from "./aiExec";
import type { Store } from "./store";

// 큐브의 AI 작업을 진행하고, 생각 세기 고치기를 시간이 지나면 닫고, 조건을 잃은 작업을 지운다.
// 실행기(aiExec.ts)가 있으면 상태가 바뀔 때 그것을 부르고, 없으면 견본 걸음을 타이머로 걷는다. 규칙은 protocol ai.ts.

export const AI_STEP_MS = 700; // 견본 한 걸음
export const EFFORT_EDIT_MS = 4000; // 마지막 세 번 두드림 · 세기 변경 뒤 고치기를 닫기까지

const live = (c: Cube) => c.mode === "ai" && c.xy !== null && c.link === "up";
const working = (p: AiPhase | undefined) => p === "run" || p === "ask";
const lineOf = (c: Cube | undefined) => {
  const x = c?.settings[c.current];
  return x ? `${x.usage}|${x.stage}` : "none";
};
// 끝난 작업인데 이번 변경에서 큐브의 지금 줄이 바뀌었고 새 줄이 그 작업을 시킨 줄이 아니다(다이얼로 다른 프리셋을 골랐다).
// 도는 중에 줄이 바뀌거나 빠진 작업은 끝난 모습을 남기고, 그 뒤 줄이 바뀔 때 지운다
const stale = (c: Cube, prev: Snapshot | undefined) =>
  !!prev &&
  !!c.ai &&
  !working(c.ai.phase) &&
  lineOf(c) !== lineOf(prev.cubes.find((x) => x.slot === c.slot && x.mac4 === c.mac4)) &&
  lineOf(c) !== `${c.ai.usage}|${c.ai.stage}`;

export function attachAiRun(store: Store, exec?: AiExec) {
  const steps = new Map<Slot, ReturnType<typeof setTimeout>>();
  const edits = new Map<Slot, ReturnType<typeof setTimeout>>();

  const drop = (m: Map<Slot, ReturnType<typeof setTimeout>>, slot: Slot) => {
    clearTimeout(m.get(slot));
    m.delete(slot);
  };

  function sync(s: Snapshot, prev?: Snapshot) {
    // 패드에서 빠졌거나 연결이 끊겼거나 창 모드가 됐으면 작업과 고치기를 지우고, 지금 줄이 바뀐 끝난 작업을 지운다.
    // 고친 뒤의 알림이 나머지를 맞춘다
    const old = new Set(s.cubes.filter((c) => stale(c, prev)).map((c) => c.slot));
    if (old.size || s.cubes.some((c) => (c.ai || c.effortEdit) && !live(c))) {
      store.change((d) => {
        for (const c of d.cubes)
          if (!live(c)) clearAi(c);
          else if (old.has(c.slot)) delete c.ai;
      });
      return;
    }
    const slots = new Set(s.cubes.map((c) => c.slot));
    for (const m of [steps, edits]) for (const slot of m.keys()) if (!slots.has(slot)) drop(m, slot);
    for (const c of s.cubes) {
      // 실행기가 있거나 묻는 동안 · 끝난 뒤에는 걸음이 없다
      if (exec || c.ai?.phase !== "run") drop(steps, c.slot);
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

  // 실행기에 알린다: 새로 run이 됨 → start, ask에서 run → answered, 돌던 작업이 halt · 지워짐 · 큐브 없어짐 → stop.
  // 실행기가 store를 고치면 이 함수가 다시 불리므로, 그때는 표시만 하고 지금 차례가 끝난 뒤 새 상태로 한 번 더 본다
  const seen = new Map<Slot, { mac4: string; phase: AiPhase | undefined }>();
  let busy = false;
  let again = false;
  function tell() {
    if (!exec) return;
    if (busy) return void (again = true);
    busy = true;
    try {
      do {
        again = false;
        const s = store.get();
        for (const [slot, was] of seen)
          if (!s.cubes.some((c) => c.slot === slot && c.mac4 === was.mac4)) {
            seen.delete(slot);
            if (working(was.phase)) exec.stop(slot);
          }
        for (const c of s.cubes) {
          const was = seen.get(c.slot)?.phase;
          const now = c.ai?.phase;
          seen.set(c.slot, { mac4: c.mac4, phase: now });
          if (now === "run" && was === "ask") exec.answered(c.slot, true);
          else if (now === "run" && !working(was)) exec.start(c.slot);
          else if (working(was) && !working(now)) exec.stop(c.slot);
        }
      } while (again);
    } finally {
      busy = false;
    }
  }

  sync(store.get());
  tell();
  const offs = [store.subscribe(sync), store.subscribe(tell)];
  return {
    stop() {
      for (const off of offs) off();
      for (const m of [steps, edits]) for (const t of m.values()) clearTimeout(t);
    },
  };
}
