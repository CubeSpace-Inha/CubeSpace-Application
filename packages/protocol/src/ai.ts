import type { Cube, Snapshot } from "./snapshot";

// 큐브의 AI 작업 규칙(견본 흐름). 스냅샷 초안(store.change 안)의 큐브를 고친다. 화면 가짜 API와 core가 같이 쓴다.
// 진짜 AI 실행이 붙으면 stepAi 자리를 실행기가 대신하고, 나머지 규칙은 그대로 둔다.

export const AI_STEPS = 6; // 견본 작업의 걸음 수
const ASK_AT = 2; // 쓰기 과정은 이 걸음에서 한 번 묻는다

// 큐브 윗면을 두드린 결과. toggle = 부른 쪽이 모드 전환을 한다
export type TapResult = "yes" | "no" | "effort" | "toggle" | "none";

// 지금 세팅의 과정이 쓰기인가. 전체 과정이면 첫 과정으로 보고, 알 수 없으면 쓰기로 본다
function writes(s: Snapshot, c: Cube): boolean {
  const set = c.settings[c.current];
  const u = s.usages.find((x) => x.id === set?.usage);
  const stage = set?.stage === "all" ? u?.stages[0] : u?.stages.find((x) => x.key === set?.stage);
  return (stage?.access ?? "write") === "write";
}

// 패드 위 · 연결된 AI 모드 큐브인가(윗면 조작이 듣는 조건)
const live = (c: Cube) => c.mode === "ai" && c.xy !== null && c.link === "up";

export function startAi(c: Cube, task: string): void {
  if (c.mode !== "ai") throw new Error("AI 모드에서만 작업을 시킬 수 있어요");
  if (!c.xy) throw new Error("패드 위에 올려야 작업을 시킬 수 있어요");
  if (c.link === "down") throw new Error("연결이 끊겨 있어 작업을 시킬 수 없어요");
  if (!c.settings[c.current]) throw new Error("큐브에 담은 프리셋이 없어요");
  c.ai = { phase: "run", task, step: 0 };
}

// 견본 한 걸음. 쓰기 과정은 ASK_AT에서 한 번 묻고 멈춘다
export function stepAi(s: Snapshot, c: Cube): void {
  const a = c.ai;
  if (a?.phase !== "run") return;
  if (a.step === ASK_AT && !a.asked && writes(s, c)) {
    a.phase = "ask";
    a.ask = { q: "파일을 고쳐도 될까요?", d: a.task };
    return;
  }
  if (++a.step >= AI_STEPS) a.phase = "done";
}

export function answerAi(c: Cube, yes: boolean): void {
  const a = c.ai;
  if (a?.phase !== "ask") return;
  delete a.ask;
  if (yes) {
    a.phase = "run";
    a.asked = true;
  } else a.phase = "halt";
}

export function stopAi(c: Cube): void {
  if (c.ai && (c.ai.phase === "run" || c.ai.phase === "ask")) {
    c.ai.phase = "halt";
    delete c.ai.ask;
  }
}

// 진짜 실행기가 붙으면 부른다(지금은 화면 · 시험만)
export function failAi(c: Cube): void {
  if (c.ai && (c.ai.phase === "run" || c.ai.phase === "ask")) {
    c.ai.phase = "fail";
    delete c.ai.ask;
  }
}

export function clearAi(c: Cube): void {
  delete c.ai;
  delete c.effortEdit;
}

export function tapAi(c: Cube, n: 1 | 2 | 3): TapResult {
  const phase = c.ai?.phase;
  if (n === 1) {
    if (phase !== "ask") return "none";
    answerAi(c, true);
    return "yes";
  }
  if (n === 2) {
    if (phase === "ask") {
      answerAi(c, false);
      return "no";
    }
    return phase === "run" ? "none" : "toggle"; // 일하는 중 두 번 두드림이 모드를 바꾸지 않게
  }
  if (!live(c) || phase === "ask") return "none";
  if (c.effortEdit) delete c.effortEdit;
  else c.effortEdit = true;
  return "effort";
}

// 다이얼 단계가 prev에서 level로 바뀌었다. true = 여기서 처리했으니 고르기를 열지 않는다
export function dialAi(c: Cube, prev: number, level: number): boolean {
  if (c.effortEdit) {
    if (prev === 0 && level !== 0) c.effort = Math.min(2, Math.max(0, c.effort + Math.sign(level))) as Cube["effort"];
    return true;
  }
  return c.ai?.phase === "run" || c.ai?.phase === "ask";
}
