import {
  cleanDraftModels,
  createRunArchive,
  makeAiQuestion,
  type AiAttachment,
  type AiHistoryRecord,
  type AiQuestion,
  type AiRun,
  type RunArchive,
} from "@cubespace/protocol";
import { randomUUID } from "node:crypto";
import {
  addAiTemplate,
  aiWorkingDirs,
  guideApi,
  buildStages,
  checkFeedback,
  cleanPlan,
  checkPic,
  withAppPic,
  draftFrom,
  draftFromSample,
  PURPOSE_MAX,
  filterSettings,
  inRotation,
  isStoredScene,
  NAME_MAX,
  selectCubePreset,
  pickable,
  setPresetInRotation,
  setSkillBlocked,
  pruneSettings,
  aiConversationLink,
  answerAi,
  deleteAiConversation,
  openAiConversation,
  queueAi,
  unqueueAi,
  setAiProgression,
  startAi,
  presetWorkflow,
  stopAi,
  type AiModel,
  type BattLevel,
  type Cube,
  type CubeSpaceApi,
  type Diag,
  type DiagTest,
  type DraftRes,
  type FeedbackReq,
  type Library,
  type LedPic,
  type SampleWhy,
  type Slot,
  type Snapshot,
  type Usage,
  type UsageDraft,
  type WindowCommand,
  type WorkSize,
} from "@cubespace/protocol";
import * as aiFiles from "./aiFiles";
import { release, switchMode } from "./bind";
import { CloudFail, DRAFT_MS, type Cloud } from "./cloud";
import { draftEdited, draftHash } from "./plan";
import { chooseWindow, prune } from "./picker";
import { relayout, type Store } from "./store";

// null이면 지워 기본 그림으로 돌린다
function setPic<K extends string | number>(into: Record<K, LedPic>, key: K, pic: LedPic | null) {
  if (pic === null) delete into[key];
  else into[key] = pic;
}

// 화면 API의 core 쪽 구현. 규칙은 client 가짜 API(renderer/dev/fakeApi.ts)와 같다.
// 창 영역(layout)은 store가 큐브 자리로 다시 계산하므로 여기서는 고치지 않는다.

// 패드 · 창 프로그램에 시킬 일(연결이 없으면 아무 일도 하지 않는다)
export type Side = {
  archive?: RunArchive;
  prepareQuestionFiles?: (
    dir: string,
    files: import("@cubespace/protocol").AiAttachment[],
  ) => import("./aiAttachments").PreparedAiFiles;
  question?: (ai: AiRun, text: string, files?: import("./aiAttachments").PreparedAiFiles) => Promise<string>;
  prepareAttachments?: import("./aiExec").AiExec["prepareAttachments"];
  listAiModels?: CubeSpaceApi["listAiModels"];
  assistant?: import("@cubespace/protocol").PresetAssistant;
  discovered(registered: Cube[]): string[];
  rescan(): boolean;
  tryPair(): void; // 장치 추가 중이면 확인점 위 미등록 큐브 하나를 등록한다(padLink)
  find(mac4: string): boolean; // 패드에 큐브 찾기를 보낸다. 패드가 현재 연결을 확인한 큐브만 true
  command(hwnd: string, cmd: WindowCommand): void;
  skills: { install(id: string): Promise<void>; importLocal(): number }; // 스킬 받기 · 내 PC에서 불러오기(skills.ts)
  account: { connect(): Promise<string>; disconnect(): Promise<void> }; // ChatGPT 계정 연결 · 끊기(account.ts)
  isDir(path: string): boolean; // 작업 폴더가 있는가
  cloud: Partial<Pick<Cloud, "guideLibrary">> &
    Pick<Cloud, "on" | "syncSkillLikes" | "draft" | "feedback" | "share" | "setShare" | "syncLibrary">; // 서버. 꺼져 있으면 on이 false
  library: () => Library; // 지금 쓰는 라이브러리(서버 초안의 스킬 id 검사용)
  getDiag?(): Diag; // 설정 > 테스트(diag.ts). 없으면 빈 측정
  setTest?(test: DiagTest): void; // LED · 센서 테스트(padLink)
  firmware?(): import("./firmware").FirmwareImage | null; // 올릴 수 있는 최신 큐브 빌드(firmware.ts). 없거나 올바르지 않으면 null
  updateCubes?(ids: string[], image: import("./firmware").FirmwareImage): boolean; // 올리기 차례에 넣는다(padLink). 패드가 없으면 false
};

// 질문 답변기는 AiRun을 받으므로 지난 작업 기록을 그 모양으로 바꾼다
const runOfRecord = (r: AiHistoryRecord): AiRun => ({
  id: r.id,
  phase: r.phase === "interrupted" ? "halt" : r.phase,
  task: r.task,
  step: 0,
  usage: "",
  stage: "",
  name: r.name,
  frame: "",
  frameVersion: 0,
  stages: r.stages.map((x) => ({ key: "", title: x.title, access: "read", skills: [], tasks: x.tasks })),
  at: r.at,
  flow: r.flow ?? [],
  workDir: r.workDir ?? "",
  read: [],
  attachmentNames: r.attachmentNames,
  questions: r.questions,
});

export const battLevel = (pct: number | null): BattLevel =>
  pct === null || pct > 30 ? "ok" : pct > 10 ? "low30" : "low10";

export function createApi(store: Store, side: Side): CubeSpaceApi {
  // 실제 core는 단일 인스턴스 확인 뒤 디스크 기록을 연결한다.
  const memory = createRunArchive();
  const archive = () => side.archive ?? memory;
  store.subscribe((s) => archive().observe(s));
  archive().observe(store.get());
  // 기다리는 줄의 첨부 내용(줄 id → 파일). 스냅샷에는 이름만 싣는다. 어떤 길로든 줄이 사라지면 함께 버린다
  const queuedFiles = new Map<string, AiAttachment[]>();
  store.subscribe((s) => {
    if (!queuedFiles.size) return;
    const live = new Set(s.cubes.flatMap((c) => c.queue?.map((q) => q.id) ?? []));
    for (const id of queuedFiles.keys()) if (!live.has(id)) queuedFiles.delete(id);
  });
  function change(slot: Slot, fn: (s: Snapshot, c: Cube) => void) {
    if (!store.get().cubes.some((x) => x.slot === slot)) return Promise.reject(new Error(`슬롯 ${slot}에 큐브 없음`));
    try {
      store.change((s) =>
        fn(
          s,
          s.cubes.find((x) => x.slot === slot)!,
        ),
      );
    } catch (e) {
      return Promise.reject(e as Error); // 규칙에 맞지 않는 조작(ai.ts)은 이유와 함께 거절한다
    }
    return Promise.resolve();
  }
  // 작업 폴더는 화면이 아니라 기록에서 찾는다
  function workDirOf(runId: string) {
    const dir = archive().get(runId).workDir;
    if (!dir) throw new Error("이 기록은 파일 위치를 몰라요");
    return dir;
  }
  // 검사와 쓰기를 한 번의 change 안에서 끝낸다: 같은 큐브에 둘이 와도 뒤의 것은 "이미 일하는 중이에요"로 거절된다
  function begin(
    s: Snapshot,
    c: Cube,
    slot: Slot,
    task: string,
    options: Parameters<CubeSpaceApi["startAi"]>[2],
    files: Parameters<CubeSpaceApi["startAi"]>[3],
    conversation?: string | null,
  ) {
    if (!task.trim()) throw new Error("할 일을 적어 주세요");
    if (s.account.state === "none") throw new Error("이 PC에 Codex가 없어요");
    if (s.account.state !== "on") throw new Error("ChatGPT 계정을 연결해 주세요");
    const dir =
      s.usages.find((u) => u.id === c.settings[c.current]?.usage)?.runSettings?.workDir ?? s.settings.prefs.workDir;
    if (!dir) throw new Error("작업 폴더를 골라 주세요");
    if (!side.isDir(dir)) throw new Error("작업 폴더를 찾을 수 없어요");
    startAi(s, c, task, options ?? undefined, files, aiConversationLink(s, c, archive(), conversation));
    if (files?.length) side.prepareAttachments?.(slot, files, dir);
  }
  // 펌웨어 올리기: 차례에 들었거나 올리는 중
  const NO_BUILD = "올릴 수 있는 펌웨어 빌드가 없어요";
  const updating = (c: Cube) => ["queued", "sending", "confirming"].includes(c.ota?.state ?? "");
  function update(ids: string[]) {
    const image = side.firmware?.();
    if (!image) return Promise.reject(new Error(NO_BUILD));
    if (!side.updateCubes?.(ids, image)) return Promise.reject(new Error("패드가 연결되어 있지 않아요"));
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

  const generateDraft = async (purpose: string, size: WorkSize, models: AiModel[]): Promise<UsageDraft> => {
    // 서버가 받는 한도 안으로 줄인다(하나라도 넘으면 서버가 요청 전체를 거절한다)
    const sendable = cleanDraftModels(models);
    const until = Date.now() + DRAFT_MS; // 이 호출 전체의 한도(client 한도 120초 안)
    const p = purpose.trim().slice(0, PURPOSE_MAX);
    // 추천해도 되는 라이브러리 스킬(숨김 · 철회 빼고). 받은 뒤 바뀔 수 있어 쓸 때마다 본다
    const live = () =>
      new Set(
        side
          .library()
          .skills.filter((k) => k.state !== "hidden" && k.state !== "revoked")
          .map((k) => k.id),
      );
    // 견본은 떨어지는 그 순간의 틀로 만들고, 견본에 적힌 스킬도 지금 추천할 수 있는 것만 남긴다
    const sample = (why: SampleWhy): UsageDraft => {
      const d = draftFromSample(store.get().frames, p, size);
      const ok = live();
      return {
        ...d,
        stages: d.stages.map((x) => ({ ...x, skills: x.skills.filter((id) => ok.has(id)) })),
        from: "sample",
        why,
      };
    };
    if (!side.cloud.on) return sample("off");
    const log = store.get().settings.prefs.usageLog;
    let res: DraftRes;
    try {
      res = await side.cloud.draft(
        {
          purpose: p,
          size,
          customStages: true,
          log,
          consent: log && side.cloud.share(),
          defaultGuide: store.get().defaultGuide?.body,
          ...(sendable.length && { models: sendable }),
        },
        until,
      );
    } catch (e) {
      return sample(e instanceof CloudFail ? e.why : "down");
    }
    // 서버가 새 라이브러리로 만들었으면 먼저 받는다. 못 받아도 지금 것으로 검사한다
    if (res.libraryVersion !== side.library().version) await side.cloud.syncLibrary(until);
    const d = draftFrom(store.get().frames, res.draft, p, size, live(), true);
    if (!d) return sample("bad");
    return {
      ...d,
      from: "server",
      plan: { id: res.planId, promptVersion: res.promptVersion, hash: draftHash(d) },
    };
  };

  return {
    listAiModels: (refresh) =>
      side.listAiModels?.(refresh) ?? Promise.reject(new Error("Codex 모델 목록을 불러올 수 없어요.")),
    getSnapshot: () => Promise.resolve(store.get()),
    onSnapshot: (listener) => store.subscribe((s) => listener(s)),
    // 패드의 두 번 두드림과 같은 규칙(bind.ts switchMode)
    setMode(slot, mode) {
      let hwnd = null as string | null;
      const result = change(slot, (s, c) => (hwnd = switchMode(s, c, mode)));
      if (hwnd) side.command(hwnd, "minOnly");
      return result;
    },
    // 화면의 창 변경: 큐브를 돌려 고르기의 확정과 같은 규칙(picker.ts chooseWindow).
    // 풀기(null)는 모드와 상관없다(AI 모드 큐브가 기억한 창도 푼다).
    // 다른 큐브가 맡은 창이면 그 큐브에서 풀고 이 큐브에 묶는다(맞바꾸지 않는다: 그 큐브는 빈다)
    setCubeWindow(slot, id) {
      let hwnd = null as string | null;
      const result = change(slot, (s, c) => {
        if (id === null) {
          hwnd = chooseWindow(s, c, null);
          return;
        }
        if (c.mode !== "window") throw new Error("창 모드인 큐브만 창을 바꿀 수 있어요");
        const w = s.windows.find((x) => x.id === id);
        const other = w?.owner && w.owner !== c.name ? s.cubes.find((x) => x.name === w.owner) : undefined;
        if (!w || !pickable(s, w) || (w.owner && w.owner !== c.name && !other))
          throw new Error("고를 수 없는 창이에요");
        if (other) release(s, other);
        hwnd = chooseWindow(s, c, id);
      });
      if (hwnd) side.command(hwnd, "minOnly");
      return result;
    },
    getDiag: () =>
      Promise.resolve(
        side.getDiag?.() ?? {
          stats: { padPipe: null, winPipe: null, usb: null, react: null, layout: null, place: null, padLed: null },
          sensors: null,
          sensorPeak: null,
        },
      ),
    async setTest(test) {
      side.setTest?.(test);
    },
    async rescanDevices() {
      if (!side.rescan()) throw new Error("패드가 연결되어 있지 않아요");
    },
    async findDevice(id) {
      if (!side.find(id)) throw new Error("연결이 끊겨 있어 찾을 수 없어요");
    },
    findCube(slot) {
      const c = store.get().cubes.find((x) => x.slot === slot);
      if (!c) return Promise.reject(new Error(`슬롯 ${slot}에 큐브 없음`));
      if (c.link === "down" || !side.find(c.mac4)) return Promise.reject(new Error("연결이 끊겨 있어 찾을 수 없어요"));
      return Promise.resolve();
    },
    ...presetWorkflow(
      store.get,
      side.assistant,
      (draft, old, reviewed) => {
        const name = draft.name.trim().slice(0, NAME_MAX) || "이름 없는 프리셋";
        if (store.get().usages.some((u) => u.name === name && u.id !== old?.id))
          throw new Error("같은 이름의 프리셋이 있어요. 이름을 바꿔 주세요");
        if (!store.get().frames.some((f) => f.id === draft.frame)) throw new Error("틀을 찾을 수 없어요");
        const stages = reviewed ? buildStages(draft) : old!.stages;
        seeIds(store.get().usages);
        const saved = old?.id ?? `u${++topId}`;
        store.change((s) => {
          const plan = cleanPlan(draft.plan) ?? old?.plan;
          const next: Usage & Pick<UsageDraft, "from" | "why"> = {
            ...draft,
            name,
            stages,
            ...(reviewed || old?.customStages ? { customStages: true } : {}),
            listOrder: old?.listOrder,
            inRotation: old ? inRotation(s, old) : true,
            id: saved,
            version: (old?.version ?? 0) + 1,
            savedAt: Date.now(),
          };
          delete next.from; // 초안에만 있는 칸은 저장하지 않는다
          delete next.why;
          if (plan) next.plan = plan;
          else delete next.plan;
          const index = s.usages.findIndex((u) => u.id === saved);
          if (index >= 0) s.usages[index] = next;
          else s.usages.push(next);
          for (const c of s.cubes) pruneSettings(s.usages, c);
          prune(s);
        });
        return saved;
      },
      generateDraft,
      () => side.listAiModels?.() ?? Promise.resolve([]),
    ),
    ...guideApi(
      (command) => side.cloud.guideLibrary?.(command) ?? Promise.reject(new Error("지침 서버에 연결해 주세요.")),
      () => store.get().defaultGuide,
      (guide) =>
        store.change((s) => {
          if (guide) s.defaultGuide = guide;
          else delete s.defaultGuide;
        }),
    ),
    async saveAiTemplate(name, draft) {
      store.change((s) => addAiTemplate(s, name, draft));
    },
    deleteUsage: (id) =>
      done(() =>
        store.change((s) => {
          if (!s.usages.some((u) => u.id === id)) return;
          seeIds(s.usages);
          s.usages = s.usages.filter((u) => u.id !== id);
          for (const c of s.cubes) pruneSettings(s.usages, c);
          prune(s);
        }),
      ),
    setPresetInRotation: (id, enabled, before) =>
      done(() =>
        store.change((s) => {
          setPresetInRotation(s, id, enabled, before);
          prune(s);
        }),
      ),
    addCubeSetting: (slot, setting) => change(slot, (s, c) => selectCubePreset(s, c, setting.usage, setting.stage)),
    selectCubePreset: (slot, usage, stage) => change(slot, (s, c) => selectCubePreset(s, c, usage, stage)),
    removeCubeSetting: (slot, usage) =>
      change(slot, (s, c) => {
        filterSettings(c, (x) => x.usage !== usage);
        prune(s);
      }),
    async syncSkillLikes(ids) {
      const s = store.get();
      const publicSkills = new Set(
        s.skills.filter((k) => k.source === "list" && k.state !== "revoked" && k.state !== "hidden").map((k) => k.id),
      );
      return side.cloud.syncSkillLikes(
        ids.filter((id) => publicSkills.has(id) && !s.settings.prefs.blockedSkills.includes(id)),
      );
    },
    async setSkillBlocked(id, blocked) {
      store.change((s) => setSkillBlocked(s, id, blocked));
    },
    async installSkill(id) {
      if (store.get().settings.prefs.blockedSkills.includes(id)) throw new Error("사용 안 함으로 표시한 스킬이에요.");
      return side.skills.install(id);
    },
    importLocalSkills: () => Promise.resolve(side.skills.importLocal()),
    setMonitor: (no) => done(() => store.change((s) => (s.monitor.no = no))),
    setRules: (patch) =>
      done(() =>
        store.change((s) => {
          Object.assign(s.settings.rules, patch);
          relayout(s); // 나누기 규칙이 바뀌면 바로 다시 배치한다
          prune(s); // 묶지 않을 앱 · 항상 위 규칙이 바뀌면 고르기 후보도 바뀐다
        }),
      ),
    setPrefs: (patch) =>
      done(() => {
        store.change((s) => Object.assign(s.settings.prefs, patch));
        // 동의는 사용 기록 모으기를 다시 켜도 저절로 살아나지 않게 함께 끈다
        if (patch.usageLog === false) side.cloud.setShare(false);
      }),
    setScenePic(scene, pic) {
      if (!isStoredScene(scene)) return Promise.reject(new Error("없는 장면"));
      if (pic !== null && !checkPic(pic)) return Promise.reject(new Error("그림 모양이 틀림"));
      return done(() => store.change((s) => setPic(s.led.scenes, scene, pic)));
    },
    setAppPic(app, pic) {
      if (!app.trim()) return Promise.reject(new Error("앱 이름이 비어 있음"));
      if (pic !== null && !checkPic(pic)) return Promise.reject(new Error("그림 모양이 틀림"));
      return done(() =>
        store.change((s) => {
          s.led.apps = withAppPic(s.led.apps, app, pic);
        }),
      );
    },
    // 큐브가 뭘 갖고 있는지 모르는 상태로 돌려 core가 전부 지우고 다시 올리게 한다.
    // 실패 표시도 지운다: picSync는 표시가 남은 동안만 실패를 보류하므로 이미 모름인 큐브의 전부 지우기도 다시 간다
    resendScenes: () =>
      done(() =>
        store.change((s) => {
          for (const c of s.cubes) delete c.sentScenes;
          s.ledSync = s.ledSync.filter((e) => e.state !== "failed");
        }),
      ),
    // 장치 추가: 켜진 미등록 큐브를 빈 슬롯 수까지 센다. 0이면 시작하지 않는다.
    // 등록은 padLink가 확인점에 올린 순서대로 한다. 이미 올려 둔 큐브가 있으면 바로 등록된다
    startPairing() {
      const s0 = store.get();
      const n = side.discovered(s0.cubes).length;
      const total = Math.min(n, 6 - s0.cubes.length);
      store.change((s) => (s.pairing = total ? { total, done: [] } : null));
      side.tryPair();
      return Promise.resolve(total);
    },
    stopPairing: () => done(() => store.change((s) => (s.pairing = null))),
    // 검사와 쓰기를 한 번의 change 안에서 끝낸다: 같은 큐브에 둘이 와도 뒤의 것은 "이미 일하는 중"으로 거절된다
    // pipe는 빈 인자를 null로 보낸다(JSON)
    startAi: (slot, task, options, files, conversation) =>
      change(slot, (s, c) => begin(s, c, slot, task, options, files ?? undefined, conversation)),
    queueAi: (slot, text, files, conversation) =>
      change(slot, (_, c) => {
        const id = queueAi(c, text, files ?? undefined, conversation);
        if (files?.length) queuedFiles.set(id, files);
      }),
    // 줄이 빠지면 구독이 첨부를 버리므로 change 안에서 먼저 꺼내 둔다
    unqueueAi(slot, id) {
      let files: AiAttachment[] = [];
      return change(slot, (_, c) => {
        unqueueAi(c, id);
        files = queuedFiles.get(id) ?? [];
      }).then(() => files);
    },
    // 줄의 대화로 시작한다: 시작이 거절되면 줄은 그대로 남는다
    sendQueuedAi: (slot, id) =>
      change(slot, (s, c) => {
        const item = c.queue?.find((q) => q.id === id);
        if (!item) throw new Error("기다리는 요청을 찾을 수 없어요");
        c.conversation = item.conversation;
        begin(s, c, slot, item.text, undefined, queuedFiles.get(id));
        unqueueAi(c, id);
      }),
    listAiConversations: async (query, page) => archive().conversations(query, page),
    getAiConversation: async (id) => archive().conversation(id),
    // 열기만 막는다. 미리보기 · 목록은 아무것도 실행하지 않으니 일하는 중에도 둔다
    resolveAiFile: async (runId, path) => {
      const dir = workDirOf(runId);
      if (aiWorkingDirs(store.get()).some((d) => aiFiles.sameDir(d, dir))) throw new Error(aiFiles.BUSY);
      return aiFiles.openableAiFile(dir, path);
    },
    readAiFile: async (runId, path) => aiFiles.readAiFile(workDirOf(runId), path),
    existingAiFiles: async (runId, paths) => aiFiles.existingAiFiles(workDirOf(runId), paths),
    async deleteAiConversation(id) {
      let failed: Error | undefined;
      store.change((s) => void (failed = deleteAiConversation(s, id, archive())));
      if (failed) throw failed;
    },
    openAiConversation: (slot, id) => change(slot, (_, c) => openAiConversation(c, id)),
    async askAi(slot, runId, text, files) {
      const cube = store.get().cubes.find((c) => c.slot === slot);
      // 지금 작업이 아니면 그 큐브가 보는 대화의 기록에만 묻는다
      let ai = cube?.ai?.id === runId ? cube.ai : undefined;
      if (!ai && cube?.conversation) {
        const record = archive().get(runId);
        if (record.conversation === cube.conversation) {
          // 옛 기록은 답할 AI를 띄울 폴더를 모른다
          if (!record.workDir) throw new Error("이 기록은 파일 위치를 몰라요");
          ai = runOfRecord(record);
        }
      }
      const q = makeAiQuestion(ai, runId, text, files);
      if (store.get().account.state !== "on") throw new Error("ChatGPT 계정을 연결해 주세요");
      const original = archive();
      const update = (entry: AiQuestion) => {
        original.question(runId, entry);
        if (store.get().cubes.find((c) => c.slot === slot)?.ai?.id !== runId) return;
        store.change((s) => {
          const a = s.cubes.find((c) => c.slot === slot)!.ai!;
          const rows = (a.questions ??= []);
          const index = rows.findIndex((row) => row.id === entry.id);
          if (index >= 0) rows[index] = entry;
          else rows.push(entry);
        });
      };
      const attachments = files?.length ? side.prepareQuestionFiles?.(ai!.workDir, files) : undefined;
      try {
        update(q);
      } catch (error) {
        attachments?.remove();
        throw error;
      }
      void Promise.resolve()
        .then(() =>
          side.question
            ? side.question(ai!, q.question, attachments)
            : `${q.stage} 단계의 질문에 대한 미리보기 답변이에요.`,
        )
        .then(
          (answer) => update({ ...q, answer }),
          (error: unknown) =>
            update({ ...q, error: error instanceof Error ? error.message : "질문에 답하지 못했어요." }),
        )
        // 답을 기록하다 던지면 잡을 곳이 없어 core가 죽는다
        .catch((error: unknown) => console.error(error instanceof Error ? error.message : error))
        .finally(() => attachments?.remove());
    },
    setAiProgression: (slot, review) => change(slot, (s, c) => setAiProgression(s, c, review)),
    stopAi: (slot) => change(slot, (_, c) => stopAi(c)),
    answerAi: (slot, yes, expected) =>
      change(slot, (_, c) => {
        if (c.ai?.phase !== "ask") throw new Error("AI가 묻고 있지 않아요");
        answerAi(c, yes, expected);
      }),
    updateCube(slot) {
      const c = store.get().cubes.find((x) => x.slot === slot);
      if (!c) return Promise.reject(new Error(`슬롯 ${slot}에 큐브 없음`));
      if (c.link !== "up") return Promise.reject(new Error("큐브가 연결되어 있지 않아요"));
      if (updating(c)) return Promise.reject(new Error("이미 올리는 중이에요"));
      return update([c.mac4]);
    },
    updateAllCubes() {
      const image = side.firmware?.();
      if (!image) return Promise.reject(new Error(NO_BUILD));
      // 붙어 있고 해시를 알며 최신과 다른 큐브. 해시를 모르는 큐브(옛 펌웨어)는 개별 올리기만 한다
      const ids = store
        .get()
        .cubes.filter((c) => c.link === "up" && c.fwHash && c.fwHash !== image.hash && !updating(c))
        .map((c) => c.mac4);
      return ids.length ? update(ids) : Promise.resolve();
    },
    unregisterCube: (slot) =>
      change(slot, (s, c) => {
        for (const w of s.windows) if (w.owner === c.name) w.owner = null;
        s.cubes = s.cubes.filter((x) => x !== c);
        s.discovered = side.discovered(s.cubes);
        relayout(s); // 등록 해제도 묶임을 푼다
        prune(s);
      }),
    connectAccount: () => side.account.connect(),
    disconnectAccount: () => side.account.disconnect(),
    sendFeedback(slot, items) {
      if (!side.cloud.on) return Promise.reject(new Error("서버를 쓰지 않는 설정이에요"));
      let req: FeedbackReq | undefined;
      const result = change(slot, (s, c) => {
        const why = checkFeedback(c.ai, items);
        if (why) throw new Error(why);
        const ai = c.ai!;
        c.ai!.rated = true;
        const u = s.usages.find((x) => x.id === ai.usage);
        req = {
          id: randomUUID(),
          frame: ai.frame,
          frameVersion: ai.frameVersion,
          items: items.map((it) => ({
            skill: it.skill,
            kind: it.kind,
            ...(it.with !== undefined && { with: it.with }),
            version: ai.read.find((r) => r.id === it.skill)!.version,
          })),
          ...(u?.plan
            ? { planId: u.plan.id, promptVersion: u.plan.promptVersion, edited: draftEdited(u, u.plan.hash) }
            : {}),
        };
      });
      return result.then(() => side.cloud.feedback(req!));
    },
    setShare(on) {
      if (on && !store.get().settings.prefs.usageLog)
        return Promise.reject(new Error("사용 기록 모으기를 먼저 켜 주세요"));
      return done(() => side.cloud.setShare(on));
    },
  };
}
