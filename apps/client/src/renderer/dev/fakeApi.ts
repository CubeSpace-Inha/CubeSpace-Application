import { previewGuideLibrary, type PreviewGuides } from "./guideLibrary";
import { applyText } from "../model/draft";
import {
  addAiTemplate,
  aiFileOpenable,
  aiFileRevealed,
  aiWorkingDirs,
  createRunArchive,
  makeAiQuestion,
  guideApi,
  buildStages,
  checkFeedback,
  cleanPlan,
  checkPic,
  withAppPic,
  cellOf,
  draftFromSample,
  filterSettings,
  inRotation,
  isStoredScene,
  NAME_MAX,
  PURPOSE_MAX,
  aiConversationLink,
  answerAi,
  deleteAiConversation,
  holdAiQueue,
  nextAiQueued,
  openAiConversation,
  queueAi,
  unqueueAi,
  setAiProgression,
  selectCubePreset,
  pickable,
  setPresetInRotation,
  setSkillBlocked,
  pruneSettings,
  startAi,
  presetWorkflow,
  stopAi,
  type CubeSpaceApi,
  type LedPic,
} from "@cubespace/protocol";
import type { AiAttachment, Cube, DiagTest, Slot, Snapshot, Usage, UsageDraft } from "@cubespace/protocol";
import { AI_HISTORY, OK } from "./fixtures";

// null이면 지워 기본 그림으로 돌린다
function withPic<K extends string | number>(from: Record<K, LedPic>, key: K, pic: LedPic | null): Record<K, LedPic> {
  const out = { ...from };
  if (pic === null) delete out[key];
  else out[key] = pic;
  return out;
}

// 1×1 투명 PNG. 견본 창에는 실제 앱 아이콘이 없어 모든 창에 같은 그림을 준다
export const FAKE_APP_ICON =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

// 장치 없이 도는 가짜 API(테스트 대역). push로 새 상태를 보내면 구독한 화면이 바뀐다.
// 조작은 창 · AI 바꾸기 규칙으로 견본 상태만 바꾼다.
// 고르기(picker)는 큐브를 돌려야 core가 연다. 가짜는 열거나 닫지 않고(picker 견본은 고르기 바 미리보기용), 그래서 core API의 고르기 정리(prune)도 없다.
export function createFakeApi(
  initial: Snapshot = OK,
  guides: PreviewGuides = { shelf: { mine: [], popular: [] }, copies: {} },
) {
  let current = initial;
  let fakeTest: DiagTest = { led: "off", sensors: false }; // 설정 > 테스트
  if (initial.usages.some((u) => u.inRotation === undefined)) {
    current = structuredClone(initial);
    for (const u of current.usages)
      u.inRotation ??= current.cubes.some((c) => c.settings.some((x) => x.usage === u.id));
  }
  const archive = createRunArchive();
  for (const r of AI_HISTORY.get(initial) ?? []) archive.restore(structuredClone(r));
  archive.observe(current);
  // core aiFiles.ts와 같은 규칙과 글. 디스크가 없으므로 그 작업이 고친 파일(지우지 않은 것)만 있는 것으로 본다
  // core처럼 기록 · 폴더를 먼저 찾고(없으면 거절), 경로는 그다음에 본다
  function fakeWorkDir(runId: string) {
    const record = archive.get(runId);
    if (!record.workDir) throw new Error("이 기록은 파일 위치를 몰라요");
    return record;
  }
  function fakeAiFile(record: ReturnType<typeof fakeWorkDir>, path: string) {
    if (typeof path !== "string" || !path || /^([\\/]|[a-zA-Z]:)/.test(path))
      throw new Error("작업 폴더 밖의 파일은 열 수 없어요");
    const parts: string[] = [];
    for (const part of path.split(/[\\/]/))
      if (part === "..") {
        if (!parts.pop()) throw new Error("작업 폴더 밖의 파일은 열 수 없어요");
      } else if (part && part !== ".") parts.push(part);
    if (!parts.length) throw new Error("파일만 열 수 있어요");
    const rel = parts.join("/");
    if (!record.files?.some((f) => f.path === rel && f.kind !== "delete")) throw new Error("파일을 찾을 수 없어요");
    return { dir: record.workDir!, rel };
  }
  const listeners = new Set<(s: Snapshot) => void>();

  // core의 createAiFollow와 같은 규칙: 새로 done이 된 작업은 같은 대화의 대기열 첫 줄(이유 없는 것)을 시작하고
  // (거절되면 줄에 이유를 남김), 줄이 없으면 추천 견본을 붙인다. halt · fail은 그 대화의 줄을 붙잡아 둔다
  const handled = new Set<string>();
  const ended = (c: Cube) => c.ai?.phase === "done" || c.ai?.phase === "halt" || c.ai?.phase === "fail";
  function follow(next: Snapshot): Snapshot {
    const fresh = next.cubes.filter((c) => ended(c) && c.ai!.id && !handled.has(c.ai!.id));
    if (!fresh.length) return next;
    const out = structuredClone(next);
    for (const { slot } of fresh) {
      const c = out.cubes.find((x) => x.slot === slot)!;
      handled.add(c.ai!.id!);
      const conversation = c.ai!.conversation ?? c.ai!.id!;
      if (c.ai!.phase !== "done") {
        holdAiQueue(c, conversation);
        continue;
      }
      const item = nextAiQueued(c, conversation);
      if (!item) {
        c.ai!.suggestions = ["테스트 더 쓰기", "바뀐 파일 검토하기"];
        continue;
      }
      const viewing = c.conversation;
      try {
        c.conversation = item.conversation;
        begin(out, c, item.text, undefined, queuedFiles.get(item.id));
        unqueueAi(c, item.id);
      } catch (e) {
        c.conversation = viewing;
        item.note = e instanceof Error ? e.message : String(e);
      }
    }
    return out;
  }

  // core처럼 기다리는 줄의 첨부 내용은 스냅샷 밖에 줄 id로 쥐고, 줄이 사라지면 버린다
  const queuedFiles = new Map<string, AiAttachment[]>();
  function push(raw: Snapshot) {
    const next = follow(raw);
    const live = new Set(next.cubes.flatMap((c) => c.queue?.map((q) => q.id) ?? []));
    for (const id of queuedFiles.keys()) if (!live.has(id)) queuedFiles.delete(id);
    archive.observe(next);
    current = next;
    for (const l of listeners) l(next);
  }

  // core와 같이 지운 프리셋의 id를 다시 주지 않는다: 지금까지 본 가장 큰 번호에서 커지기만 한다
  let topId = 0;
  let login: ReturnType<typeof setTimeout> | undefined; // 계정 연결을 기다리는 타이머
  const seeIds = (usages: Usage[]) => {
    for (const u of usages) topId = Math.max(topId, Number(/^u(\d+)$/.exec(u.id)?.[1] ?? 0));
  };

  // 복사본을 고쳐 push한다
  function change(slot: Slot, fn: (s: Snapshot, c: Cube) => void) {
    const s = structuredClone(current);
    const c = s.cubes.find((x) => x.slot === slot);
    if (!c) return Promise.reject(new Error(`슬롯 ${slot}에 큐브 없음`));
    try {
      fn(s, c);
    } catch (e) {
      return Promise.reject(e as Error); // 규칙에 맞지 않는 조작(ai.ts)은 이유와 함께 거절한다
    }
    push(s);
    return Promise.resolve();
  }

  // 가짜는 타이머가 없다: 걸음은 테스트가 push로 흉내 낸다. 거절 차례는 core와 같고, 폴더가 실제로 있는지는 보지 않는다
  function begin(
    s: Snapshot,
    c: Cube,
    task: string,
    options: Parameters<CubeSpaceApi["startAi"]>[2],
    files: Parameters<CubeSpaceApi["startAi"]>[3],
    conversation?: string | null,
  ) {
    if (!task.trim()) throw new Error("할 일을 적어 주세요");
    if (s.account.state === "none") throw new Error("이 PC에 Codex가 없어요");
    if (s.account.state !== "on") throw new Error("ChatGPT 계정을 연결해 주세요");
    if (!(
      s.usages.find((u) => u.id === c.settings[c.current]?.usage)?.runSettings?.workDir ?? s.settings.prefs.workDir
    ))
      throw new Error("작업 폴더를 골라 주세요");
    startAi(s, c, task, options ?? undefined, files, aiConversationLink(s, c, archive, conversation));
  }

  const previewGuides = previewGuideLibrary(guides);
  const api: CubeSpaceApi = {
    listAiModels: async () => [
      {
        model: "preview",
        name: "미리보기 모델",
        isDefault: true,
        defaultEffort: "medium",
        efforts: ["low", "medium", "high"],
      },
      {
        model: "preview-fast",
        name: "빠른 미리보기 모델",
        isDefault: false,
        defaultEffort: "low",
        efforts: ["low", "medium"],
      },
    ],
    getSnapshot: () => Promise.resolve(current),
    onSnapshot(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // core와 같은 모드별 기억: AI로 가면 맡은 창을 내리고, 창으로 오면 패드 위일 때 올린다.
    // 배치는 견본 그대로 두고 칸 열쇠만 바꾼다. 켜진 창이 없는 큐브가 창 모드로 오면 칸을 뺀다(다시 나누지는 않는다)
    setMode: (slot, mode) =>
      change(slot, (s, c) => {
        if (c.mode === mode) return;
        const from = cellOf(c);
        c.mode = mode;
        const w = s.windows.find((x) => x.id === c.window);
        if (mode === "ai" && w?.status === "linked") w.status = "minimized";
        else if (mode === "window" && c.xy && (w?.status === "minimized" || w?.status === "noResponse"))
          w.status = "linked";
        const to = mode === "ai" || w?.status === "linked" ? cellOf(c) : null;
        s.layout = s.layout.flatMap((p) => (p.window !== from ? [p] : to ? [{ ...p, window: to }] : []));
      }),
    // 브라우저 미리보기 · 테스트: 그럴듯한 측정값. 센서는 가운데가 밝다
    async getDiag() {
      const st = (v: number) => ({ last: v, avg: v, max: v * 2, n: 30 });
      return {
        stats: {
          padPipe: st(1.2),
          winPipe: st(0.9),
          usb: st(28),
          react: st(3),
          layout: st(35),
          place: st(320),
          padLed: st(140),
        },
        sensors: fakeTest.sensors ? Array.from({ length: 77 }, (_, i) => 40 + (i === 38 ? 900 : (i * 7) % 30)) : null,
        sensorPeak: fakeTest.sensors
          ? Array.from({ length: 77 }, (_, i) => 60 + (i === 38 ? 950 : (i * 7) % 30))
          : null,
      };
    },
    async setTest(t) {
      fakeTest = { ...t };
    },
    async rescanDevices() {
      if (current.pad.session !== "up") throw new Error("패드가 연결되어 있지 않아요");
    },
    async findDevice(id) {
      const registered = current.cubes.find((c) => c.mac4 === id);
      const online = registered ? registered.link === "up" : current.discovered?.includes(id);
      if (current.pad.session !== "up" || !online) throw new Error("연결이 끊겨 있어 찾을 수 없어요");
    },
    findCube(slot) {
      const c = current.cubes.find((x) => x.slot === slot);
      if (!c) return Promise.reject(new Error(`슬롯 ${slot}에 큐브 없음`));
      if (c.link === "down" || current.pad.session === "lost")
        return Promise.reject(new Error("연결이 끊겨 있어 찾을 수 없어요"));
      return Promise.resolve();
    },
    // core와 같은 서버 연결 조건과 검토 영수증을 쓴다.
    ...presetWorkflow(
      () => current,
      {
        revise: async (d, messages) => {
          const base = { ...d, loads: [] };
          const r = applyText(base, messages.at(-1)?.text ?? "");
          return { draft: r.draft === base ? null : r.draft, reply: r.reply };
        },
        review: async () => ({ errors: [], suggestions: [] }),
      },
      (draft, old, reviewed) => {
        const name = draft.name.trim().slice(0, NAME_MAX) || "이름 없는 프리셋";
        if (current.usages.some((u) => u.name === name && u.id !== old?.id))
          throw new Error("같은 이름의 프리셋이 있어요. 이름을 바꿔 주세요");
        if (!current.frames.some((f) => f.id === draft.frame)) throw new Error("틀을 찾을 수 없어요");
        const s = structuredClone(current);
        seeIds(s.usages);
        const saved = old?.id ?? `u${++topId}`;
        const stages = reviewed ? buildStages(draft) : old!.stages;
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
        delete next.from;
        delete next.why;
        if (plan) next.plan = plan;
        else delete next.plan;
        const index = s.usages.findIndex((u) => u.id === saved);
        if (index >= 0) s.usages[index] = next;
        else s.usages.push(next);
        for (const c of s.cubes) pruneSettings(s.usages, c);
        push(s);
        return saved;
      },
      async (purpose, size) => {
        const d = draftFromSample(current.frames, purpose.trim().slice(0, PURPOSE_MAX), size);
        return {
          ...d,
          from: "sample",
          why: current.cloud.on ? "down" : "off",
        };
      },
    ),
    ...guideApi(
      async (cmd) => {
        if (!current.cloud.on) throw new Error("지침 보관함을 열려면 서버에 연결해 주세요.");
        return previewGuides(cmd);
      },
      () => current.defaultGuide,
      (guide) => {
        const s = structuredClone(current);
        if (guide) s.defaultGuide = guide;
        else delete s.defaultGuide;
        push(s);
      },
    ),
    async saveAiTemplate(name, draft) {
      const s = structuredClone(current);
      addAiTemplate(s, name, draft);
      push(s);
    },
    deleteUsage(id) {
      if (!current.usages.some((u) => u.id === id)) return Promise.resolve();
      const s = structuredClone(current);
      seeIds(s.usages);
      s.usages = s.usages.filter((u) => u.id !== id);
      for (const c of s.cubes) pruneSettings(s.usages, c);
      push(s);
      return Promise.resolve();
    },
    async setPresetInRotation(id, enabled, before) {
      const s = structuredClone(current);
      setPresetInRotation(s, id, enabled, before);
      push(s);
    },
    addCubeSetting: (slot, setting) => change(slot, (s, c) => selectCubePreset(s, c, setting.usage, setting.stage)),
    selectCubePreset: (slot, usage, stage) => change(slot, (s, c) => selectCubePreset(s, c, usage, stage)),
    // core picker.ts chooseWindow의 견본: 새 창이 앞 창의 칸에 들어가고 앞 창은 최소화한다.
    // 풀기(null)는 모드와 상관없고, 다른 큐브가 맡은 창이면 그 큐브에서 풀고 묶는다(core api.ts setCubeWindow)
    setCubeWindow: (slot, id) =>
      change(slot, (s, c) => {
        if (id !== null && c.mode !== "window") throw new Error("창 모드인 큐브만 창을 바꿀 수 있어요");
        const w = id === null ? undefined : s.windows.find((x) => x.id === id);
        const other = w?.owner && w.owner !== c.name ? s.cubes.find((x) => x.name === w.owner) : undefined;
        if (id !== null && (!w || !pickable(s, w) || (w.owner && w.owner !== c.name && !other)))
          throw new Error("고를 수 없는 창이에요");
        if (other && w) {
          other.window = null;
          w.owner = null;
          s.layout = s.layout.filter((p) => p.window !== w.id);
        }
        const prev = s.windows.find((w) => w.id === c.window);
        if (prev?.id === id) return;
        if (prev) Object.assign(prev, { owner: null, status: prev.status === "linked" ? "minimized" : prev.status });
        const next = id === null ? undefined : s.windows.find((w) => w.id === id);
        if (next) Object.assign(next, { owner: c.name, status: next.status === "minimized" ? "linked" : next.status });
        c.window = id;
        s.layout = s.layout.flatMap((p) => (p.window !== prev?.id ? [p] : id ? [{ ...p, window: id }] : []));
      }),
    getAppIcon: async (id) => (current.windows.some((w) => w.id === id) ? FAKE_APP_ICON : null),
    removeCubeSetting: (slot, usage) => change(slot, (_, c) => filterSettings(c, (x) => x.usage !== usage)),
    async syncSkillLikes(ids) {
      return Object.fromEntries(
        current.skills
          .filter(
            (k) => k.source === "list" && ids.includes(k.id) && !current.settings.prefs.blockedSkills.includes(k.id),
          )
          .map((k) => [k.id, 1]),
      );
    },
    async setSkillBlocked(id, blocked) {
      const s = structuredClone(current);
      setSkillBlocked(s, id, blocked);
      push(s);
    },
    installSkill(id) {
      if (current.settings.prefs.blockedSkills.includes(id))
        return Promise.reject(new Error("사용 안 함으로 표시한 스킬이에요."));
      const k = current.skills.find((x) => x.id === id);
      if (!k) return Promise.reject(new Error("목록에 없는 스킬이에요"));
      if (k.state === "revoked") return Promise.reject(new Error("철회된 스킬이에요"));
      push({ ...current, skills: current.skills.map((x) => (x === k ? { ...x, installed: true } : x)) });
      return Promise.resolve();
    },
    importLocalSkills: () => Promise.resolve(0),
    setMonitor(no) {
      push({ ...current, monitor: { ...current.monitor, no } });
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
    setPrefs(patch) {
      push({
        ...current,
        settings: { ...current.settings, prefs: { ...current.settings.prefs, ...patch } },
        // core처럼 사용 기록 모으기를 끄면 동의도 끈다
        cloud: patch.usageLog === false ? { ...current.cloud, share: false } : current.cloud,
      });
      return Promise.resolve();
    },
    setScenePic(scene, pic) {
      if (!isStoredScene(scene)) return Promise.reject(new Error("없는 장면"));
      if (pic !== null && !checkPic(pic)) return Promise.reject(new Error("그림 모양이 틀림"));
      push({ ...current, led: { ...current.led, scenes: withPic(current.led.scenes, scene, pic) } });
      return Promise.resolve();
    },
    setAppPic(app, pic) {
      if (!app.trim()) return Promise.reject(new Error("앱 이름이 비어 있음"));
      if (pic !== null && !checkPic(pic)) return Promise.reject(new Error("그림 모양이 틀림"));
      push({ ...current, led: { ...current.led, apps: withAppPic(current.led.apps, app, pic) } });
      return Promise.resolve();
    },
    resendScenes() {
      push({
        ...current,
        cubes: current.cubes.map((c) => ({ ...c, sentScenes: undefined })),
        ledSync: current.ledSync.filter((e) => e.state !== "failed"),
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
    // 가짜는 타이머가 없다: 걸음은 테스트가 push로 흉내 낸다. 거절 차례는 core와 같고, 폴더가 실제로 있는지는 보지 않는다
    startAi: (slot, task, options, files, conversation) =>
      change(slot, (s, c) => begin(s, c, task, options, files ?? undefined, conversation)),
    queueAi: (slot, text, files, conversation) =>
      change(slot, (_, c) => {
        const id = queueAi(c, text, files ?? undefined, conversation);
        if (files?.length) queuedFiles.set(id, files);
      }),
    unqueueAi(slot, id) {
      let files: AiAttachment[] = [];
      return change(slot, (_, c) => {
        unqueueAi(c, id);
        files = queuedFiles.get(id) ?? [];
      }).then(() => files);
    },
    sendQueuedAi: (slot, id) =>
      change(slot, (s, c) => {
        const item = c.queue?.find((q) => q.id === id);
        if (!item) throw new Error("기다리는 요청을 찾을 수 없어요");
        c.conversation = item.conversation;
        begin(s, c, item.text, undefined, queuedFiles.get(id));
        unqueueAi(c, id);
      }),
    listAiConversations: async (query, page) => archive.conversations(query, page),
    getAiConversation: async (id) => archive.conversation(id),
    resolveAiFile: async (runId, path) => {
      // core처럼 기록을 찾은 뒤, 경로를 보기 전에 일하는 폴더인지 본다(가짜는 링크가 없어 글로 견준다)
      const record = fakeWorkDir(runId);
      if (aiWorkingDirs(current).includes(record.workDir!))
        throw new Error("AI가 이 폴더에서 일하는 중이에요. 끝난 뒤 열어 주세요");
      const { dir, rel } = fakeAiFile(record, path);
      // core의 POSIX 실행 권한 검사는 하지 않는다(가짜에는 파일 권한이 없다)
      if (!aiFileOpenable(rel)) throw new Error("이 파일 형식은 여기서 열 수 없어요");
      return { path: `${dir}/${rel}`, reveal: aiFileRevealed(rel) };
    },
    readAiFile: async (runId, path) => {
      const record = fakeWorkDir(runId);
      if (typeof path !== "string" || !/\.(md|markdown)$/i.test(path))
        throw new Error("마크다운 파일만 미리 볼 수 있어요");
      return `# ${fakeAiFile(record, path).rel}\n\n미리보기 **견본** 문서예요.\n\n- 하나\n- 둘\n`;
    },
    existingAiFiles: async (runId, paths) => {
      const record = fakeWorkDir(runId);
      if (!Array.isArray(paths)) throw new Error("경로 목록을 확인해 주세요");
      return paths.slice(0, 50).filter((p) => {
        try {
          fakeAiFile(record, p);
          return true;
        } catch {
          return false;
        }
      });
    },
    deleteAiConversation: async (id) => {
      const s = structuredClone(current);
      const failed = deleteAiConversation(s, id, archive);
      push(s);
      if (failed) throw failed;
    },
    openAiConversation: (slot, id) => change(slot, (_, c) => openAiConversation(c, id)),
    askAi: (slot, runId, text, files) =>
      change(slot, (s, c) => {
        // 지금 작업이 아니면 그 큐브가 보는 대화의 기록에만 묻는다
        const live = c.ai?.id === runId ? c.ai : undefined;
        const record = !live && c.conversation ? archive.get(runId) : undefined;
        if (record && record.conversation === c.conversation && !record.workDir)
          throw new Error("이 기록은 파일 위치를 몰라요");
        const q = makeAiQuestion(
          live ?? (record?.conversation === c.conversation ? record : undefined),
          runId,
          text,
          files,
        );
        if (s.account.state !== "on") throw new Error("ChatGPT 계정을 연결해 주세요");
        q.answer = `${q.stage} 단계의 질문에 대한 미리보기 답변이에요.`;
        archive.question(runId, q);
        if (live) (c.ai!.questions ??= []).push(q);
      }),
    setAiProgression: (slot, review) => change(slot, (s, c) => setAiProgression(s, c, review)),
    stopAi: (slot) => change(slot, (_, c) => stopAi(c)),
    answerAi: (slot, yes, expected) =>
      change(slot, (_, c) => {
        if (c.ai?.phase !== "ask") throw new Error("AI가 묻고 있지 않아요");
        answerAi(c, yes, expected);
      }),
    unregisterCube: (slot) =>
      change(slot, (s, c) => {
        for (const w of s.windows) if (w.owner === c.name) w.owner = null;
        s.cubes = s.cubes.filter((x) => x !== c);
        if (s.pad.session === "up" && c.link === "up") s.discovered = [...(s.discovered ?? []), c.mac4];
      }),
    // core와 같은 차례로 거절한다. 서버로 보내지는 않고 평가했다는 표시만 남긴다
    sendFeedback(slot, items) {
      if (!current.cloud.on) return Promise.reject(new Error("서버를 쓰지 않는 설정이에요"));
      return change(slot, (_, c) => {
        const why = checkFeedback(c.ai, items);
        if (why) throw new Error(why);
        c.ai!.rated = true;
      });
    },
    setShare(on) {
      if (on && !current.settings.prefs.usageLog) return Promise.reject(new Error("사용 기록 모으기를 먼저 켜 주세요"));
      // core의 꺼진 cloud는 snapshot의 동의를 바꾸지 않는다(끄기만 install.json에 남긴다)
      if (current.cloud.on) push({ ...current, cloud: { ...current.cloud, share: on } });
      return Promise.resolve();
    },
    // 계정: 브라우저 로그인 대신 2.4초 뒤 plus로 연결된다. 주소는 앱 main이 열므로 화면에는 ""을 준다
    connectAccount() {
      if (current.account.state === "none") return Promise.reject(new Error("이 PC에 Codex가 없어요"));
      if (current.account.state !== "wait") {
        push({ ...current, account: { state: "wait", plan: null } });
        login = setTimeout(() => push({ ...current, account: { state: "on", plan: "plus" } }), 2_400);
      }
      return Promise.resolve("");
    },
    disconnectAccount() {
      clearTimeout(login);
      if (current.account.state === "wait" || current.account.state === "on")
        push({ ...current, account: { state: "off", plan: null } });
      return Promise.resolve();
    },
  };

  return { api, push };
}
