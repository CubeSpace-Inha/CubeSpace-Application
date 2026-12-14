import { attachmentSize, checkAiAttachments, type AiAttachment } from "./aiAttachment";
import type { RunArchive } from "./aiHistory";
import type { AiQueued, AiRun, AiStageRef, Cube, Snapshot } from "./snapshot";
import { stageRunSettings, validPresetSettings, type AiRunOptions } from "./presetSettings";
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
  return run.stages[run.at]?.access !== "read";
}

// 패드 위 · 연결된 AI 모드 큐브인가(윗면 조작이 듣는 조건)
const live = (c: Cube) => c.mode === "ai" && c.xy !== null && c.link === "up";

export function canChooseProgression(s: Snapshot, c: Cube): boolean {
  const setting = c.settings[c.current];
  return (
    c.mode === "ai" && setting?.stage === "all" && s.usages.some((u) => u.id === setting.usage && u.stages.length > 1)
  );
}

export function setAiProgression(s: Snapshot, c: Cube, review: boolean) {
  if (typeof review !== "boolean" || !canChooseProgression(s, c) || c.ai?.phase === "run" || c.ai?.phase === "ask")
    throw new Error("전체 과정을 시작하기 전에 진행 방식을 골라 주세요");
  if (review) c.reviewPreset = c.settings[c.current]!.usage;
  else delete c.reviewPreset;
}

// 지금 줄의 프리셋 이름과 범위의 과정, 작업 폴더를 함께 담는다. 시작할 때 정한 권한은 작업이 끝날 때까지 유지한다
export function startAi(
  s: Snapshot,
  c: Cube,
  task: string,
  options?: AiRunOptions,
  files: AiAttachment[] = [],
  link?: { conversation: string; context: string },
): void {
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
      ...(x.tasks && { tasks: [...x.tasks] }),
      access,
      skills: x.skills.filter((id) => !s.settings.prefs.blockedSkills?.includes(id)),
      ...stageRunSettings(x),
    });
  }
  if (!stages.length) throw new Error("프리셋의 과정이 틀과 달라요");
  const runSettings = u.runSettings || options ? { ...u.runSettings } : undefined;
  let override: ReturnType<typeof stageRunSettings> = {};
  if (options !== undefined) {
    if (!runSettings || !options || typeof options !== "object" || Array.isArray(options))
      throw new Error("실행 옵션을 확인해 주세요");
    const { progression, ...modelSettings } = options;
    if (
      (progression !== undefined && progression !== "auto" && progression !== "review") ||
      (progression === "review" && (set.stage !== "all" || stages.length < 2)) ||
      Object.keys(modelSettings).some((k) => k !== "model" && k !== "effort") ||
      !validPresetSettings(modelSettings)
    )
      throw new Error("실행 옵션을 확인해 주세요");
    if (progression === undefined || Object.keys(modelSettings).length) {
      runSettings.model = modelSettings.model;
      runSettings.effort = modelSettings.effort;
      override = stageRunSettings(modelSettings);
    }
  }
  checkAiAttachments(files);
  const review =
    (options?.progression ?? (canChooseProgression(s, c) && c.reviewPreset === u.id ? "review" : "auto")) === "review";
  delete c.reviewPreset;
  c.ai = {
    id: crypto.randomUUID(),
    ...(files.length && { attachmentNames: files.map((f) => f.name) }),
    phase: "run",
    ...(review && { progression: "review" as const }),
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
    ...(Object.keys(override).length && { override }),
    workDir: u.runSettings?.workDir ?? s.settings.prefs.workDir,
    ...(link && { conversation: link.conversation, ...(link.context && { context: link.context }) }),
  };
  // 새 대화는 첫 작업 id가 번호가 된다
  c.conversation = link?.conversation ?? c.ai.id!;
}

const running = (c: Cube) => c.ai?.phase === "run" || c.ai?.phase === "ask";
// 일하는 중인 작업의 폴더. 그 폴더의 파일은 검사한 뒤 열기 전에 AI가 바꿀 수 있어 열기를 막는다
export const aiWorkingDirs = (s: Snapshot) => s.cubes.filter(running).map((c) => c.ai!.workDir);
const conversationOf = (c: Cube) => c.ai && (c.ai.conversation ?? c.ai.id);

// 화면이 보낸 때 보던 대화(expected)와 지금 큐브가 보는 대화가 다르면 거절한다. 첨부를 읽는 사이 다른 대화를 열면
// 요청이 그 대화로 가지 않게. undefined = 확인하지 않음(대기열 자동 시작 등)
function checkViewed(now: string | null, expected: string | null | undefined) {
  if (expected !== undefined && expected !== now) throw new Error("보던 대화가 바뀌었어요. 다시 보내 주세요");
}

// 보는 대화를 이어 시작할 때 쓸 번호와 앞 내용. 다른 큐브가 그 대화를 진행 중이면 거절한다
export function aiConversationLink(s: Snapshot, c: Cube, archive: RunArchive, expected?: string | null) {
  const id = c.conversation;
  checkViewed(id ?? null, expected);
  if (!id) return undefined;
  const busy = s.cubes.find((x) => x !== c && running(x) && conversationOf(x) === id);
  if (busy) throw new Error(`이 대화는 큐브 ${busy.name}가 진행 중이에요`);
  let context = "";
  try {
    context = archive.contextFor(id);
  } catch (error) {
    // 기록 파일이 사라졌어도 새 작업은 앞 내용 없이 시작한다
    console.warn("대화의 앞 내용을 읽지 못했어요:", error);
  }
  return { conversation: id, context };
}

// 진행 중인지는 지우는 시점의 스냅샷으로 다시 본다. 보던 큐브는 같은 변경 안에서 비워야 기록이 되살아나지 않는다.
// 기록을 일부만 지웠어도 보던 큐브는 비우고 그 오류를 돌려준다(부른 쪽이 변경을 남긴 뒤 던진다)
export function deleteAiConversation(s: Snapshot, id: string, archive: RunArchive): Error | undefined {
  const busy = s.cubes.find((x) => running(x) && conversationOf(x) === id);
  if (busy) throw new Error("진행 중인 작업이 있는 대화는 지울 수 없어요");
  let failed: Error | undefined;
  try {
    archive.removeConversation(id);
  } catch (e) {
    failed = e instanceof Error ? e : new Error(String(e));
  }
  for (const x of s.cubes) {
    // 지운 대화에 묶인 대기열 줄도 함께 버린다(보낼 곳이 없다)
    if (x.queue) {
      x.queue = x.queue.filter((q) => q.conversation !== id);
      if (!x.queue.length) delete x.queue;
    }
    if (x.conversation === id || conversationOf(x) === id) {
      x.conversation = null;
      delete x.ai;
    }
  }
  return failed;
}

// 일하는 큐브는 보는 대화를 그대로 둔다(화면이 읽기 전용으로 연다)
export function openAiConversation(c: Cube, id: string | null): void {
  if (running(c)) return;
  if (id !== c.conversation && c.ai) delete c.ai;
  c.conversation = id;
}

export const AI_QUEUE_MAX = 5;
export const AI_QUEUE_HELD = "멈춰서 보내지 않았어요";

// 일하는 중에 보낸 글을 지금 보는 대화에 묶어 줄 세운다. 첨부는 이름 · 크기만 남기고 내용은 부른 쪽이 줄 id로 쥔다
export function queueAi(c: Cube, text: string, files: AiAttachment[] = [], expected?: string | null): string {
  if (!text.trim()) throw new Error("할 일을 적어 주세요");
  const conversation = c.conversation ?? c.ai?.conversation ?? c.ai?.id;
  checkViewed(conversation ?? null, expected);
  if (!conversation) throw new Error("이어 갈 대화가 없어요");
  if ((c.queue?.length ?? 0) >= AI_QUEUE_MAX) throw new Error("기다리는 요청은 5개까지예요");
  checkAiAttachments(files);
  const id = crypto.randomUUID();
  (c.queue ??= []).push({
    id,
    conversation,
    text,
    ...(files.length && { files: files.map((f) => ({ name: f.name, size: attachmentSize(f.base64) })) }),
  });
  return id;
}

// 그 줄을 빼서 돌려준다
export function unqueueAi(c: Cube, id: string): AiQueued {
  const i = c.queue?.findIndex((q) => q.id === id) ?? -1;
  if (i < 0) throw new Error("기다리는 요청을 찾을 수 없어요");
  const [item] = c.queue!.splice(i, 1);
  if (!c.queue!.length) delete c.queue;
  return item!;
}

// done 뒤 자동으로 보낼 줄: 그 대화의 첫 줄, 이유(note)가 없을 때만. 이유가 있는 줄은 "지금 보내기"만 보낸다.
// 첫 줄이 붙잡혀 있으면 뒤 줄도 기다린다(보낸 순서를 앞지르지 않는다)
export function nextAiQueued(c: Cube, conversation: string) {
  const head = c.queue?.find((q) => q.conversation === conversation);
  return head?.note === undefined ? head : undefined;
}

// halt · fail로 끝난 대화의 줄은 다음 done에도 저절로 가지 않게 표시한다
export function holdAiQueue(c: Cube, conversation: string): void {
  for (const q of c.queue ?? []) if (q.conversation === conversation) q.note ??= AI_QUEUE_HELD;
}

export function stageCheckpoint(a: AiRun): NonNullable<AiRun["ask"]> {
  return {
    kind: "stage",
    q: `${a.stages[a.at]!.title} 단계를 시작할까요?`,
    d: `${a.stages[a.at - 1]!.title} 결과를 확인해 주세요.`,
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
  if (++a.step < AI_STEPS) return;
  if (a.at + 1 >= a.stages.length) {
    end(a, "done");
    return;
  }
  a.flow.push({ id: `prev-${a.at}`, kind: "prev", text: a.stages[a.at]!.title });
  a.at += 1;
  a.step = 0;
  if (a.progression === "review") {
    a.phase = "ask";
    a.ask = stageCheckpoint(a);
  }
}

export type AiApproval = { runId: string | null; at: number; kind: "stage" | "write" };

export function aiApproval(a: AiRun): AiApproval {
  return { runId: a.id ?? null, at: a.at, kind: a.ask?.kind ?? "write" };
}

// 일이 끝난 상태로 바꾸고 끝난 시각을 적는다(끝남 · 멈춤 표시가 3초 뒤 사라지게)
function end(a: AiRun, phase: "done" | "halt" | "fail"): void {
  a.phase = phase;
  a.endedAt = Date.now();
}

export function answerAi(c: Cube, yes: boolean, expected?: AiApproval): void {
  const a = c.ai;
  if (a?.phase !== "ask") return;
  if (expected !== undefined) {
    const current = aiApproval(a);
    if (!expected || expected.runId !== current.runId || expected.at !== current.at || expected.kind !== current.kind)
      throw new Error("질문이 바뀌었어요. 현재 질문을 확인해 주세요.");
  }
  const checkpoint = a.ask?.kind === "stage";
  delete a.ask;
  if (yes) {
    a.phase = "run";
    if (!checkpoint) a.asked = true;
  } else end(a, "halt");
}

export function stopAi(c: Cube): void {
  if (c.ai && (c.ai.phase === "run" || c.ai.phase === "ask")) {
    end(c.ai, "halt");
    delete c.ai.ask;
  }
}

// 진짜 실행기가 붙으면 부른다(지금은 화면 · 시험만)
export function failAi(c: Cube): void {
  if (c.ai && (c.ai.phase === "run" || c.ai.phase === "ask")) {
    end(c.ai, "fail");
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
