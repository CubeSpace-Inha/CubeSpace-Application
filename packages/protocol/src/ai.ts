import type { AiRun, AiStageRef, Cube, Snapshot } from "./snapshot";
import { validPresetSettings, type AiRunOptions } from "./presetSettings";
import { usageStageAccess, hasRunnableStages } from "./usage";

// 큐브의 AI 작업 규칙. 스냅샷 초안(store.change 안)의 큐브를 고친다. 화면 가짜 API와 core가 같이 쓴다.
// stepAi는 실행기가 없을 때의 견본 걸음이다(core에 데이터 폴더가 있으면 Codex 실행기가 대신한다).

export const AI_STEPS = 6; // 견본 작업의 걸음 수
const ASK_AT = 2; // 쓰기 과정은 이 걸음에서 한 번 묻는다

// 큐브 윗면을 두드린 결과. toggle = 부른 쪽이 모드 전환을 한다
export type TapResult = "yes" | "no" | "effort" | "toggle" | "none";

// 시작할 때 담은 세팅의 과정이 쓰기인가. 전체 과정이면 첫 과정으로 보고, 알 수 없으면 쓰기로 본다
function writes(s: Snapshot, run: AiRun): boolean {
  if (!s.usages.some((u) => u.id === run.usage)) return true;
  return run.stages[0]?.access !== "read";
}

// 패드 위 · 연결된 AI 모드 큐브인가(윗면 조작이 듣는 조건)
const live = (c: Cube) => c.mode === "ai" && c.xy !== null && c.link === "up";

// 지금 줄의 프리셋 이름과 범위의 과정, 작업 폴더를 함께 담는다. 시작할 때 정한 권한은 작업이 끝날 때까지 유지한다
export function startAi(s: Snapshot, c: Cube, task: string, options?: AiRunOptions): void {
  if (c.mode !== "ai") throw new Error("AI 모드에서만 작업을 시킬 수 있어요");
  // 패드가 끊기면 큐브 자리 · 연결은 끊기기 전 값이 남으므로 따로 본다
  if (s.pad.session !== "up") throw new Error("패드가 연결돼 있지 않아요");
  if (!c.xy) throw new Error("패드 위에 올려야 작업을 시킬 수 있어요");
  if (c.link === "down") throw new Error("연결이 끊겨 있어 작업을 시킬 수 없어요");
  if (c.ai?.phase === "run" || c.ai?.phase === "ask") throw new Error("이미 일하는 중이에요");
  const set = c.settings[c.current];
  const u = s.usages.find((x) => x.id === set?.usage);
  if (!set || !u) throw new Error("큐브에 담은 프리셋이 없어요");
  const frame = s.frames.find((f) => f.id === u.frame);
  if (!frame) throw new Error("틀을 찾을 수 없어요");
  if (!hasRunnableStages(s.frames, u)) throw new Error("프리셋의 과정이 틀과 달라요");
  const range = set.stage === "all" ? u.stages : u.stages.filter((x) => x.key === set.stage);
  const stages: AiStageRef[] = [];
  for (const x of range) {
    const access = usageStageAccess(u, x, s.frames);
    if (!access) throw new Error("프리셋의 과정이 틀과 달라요");
    if (u.runSettings?.readOnly && access === "write") throw new Error("읽기 전용 프리셋에 쓰기 단계가 있어요");
    stages.push({
      key: x.key,
      title: x.title,
      access,
      skills: x.skills.filter((id) => !s.settings.prefs.blockedSkills?.includes(id)),
    });
  }
  if (!stages.length) throw new Error("프리셋의 과정이 틀과 달라요");
  const runSettings = u.runSettings || options ? { ...u.runSettings } : undefined;
  if (options !== undefined) {
    if (
      !runSettings ||
      !validPresetSettings(options) ||
      Object.keys(options).some((k) => k !== "model" && k !== "effort")
    )
      throw new Error("실행 옵션을 확인해 주세요");
    runSettings.model = options.model;
    runSettings.effort = options.effort;
  }
  c.ai = {
    phase: "run",
    task,
    step: 0,
    usage: set.usage,
    stage: set.stage,
    name: u.name,
    frame: frame.id,
    frameVersion: frame.version,
    stages,
    at: 0,
    flow: [],
    read: [],
    ...(runSettings && { runSettings }),
    workDir: u.runSettings?.workDir ?? s.settings.prefs.workDir,
  };
}

// 견본 한 걸음. 쓰기 과정은 ASK_AT에서 한 번 묻고 멈춘다
export function stepAi(s: Snapshot, c: Cube): void {
  const a = c.ai;
  if (a?.phase !== "run") return;
  if (a.step === ASK_AT && !a.asked && writes(s, a)) {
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
