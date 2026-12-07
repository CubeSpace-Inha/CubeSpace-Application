import { randomUUID } from "node:crypto";
import {
  checkFeedback,
  cleanPlan,
  checkPic,
  draftFrom,
  draftFromSample,
  PURPOSE_MAX,
  filterSettings,
  isStoredScene,
  NAME_MAX,
  pruneSettings,
  answerAi,
  startAi,
  stagesMatchFrame,
  stagesOf,
  stopAi,
  type BattLevel,
  type Cube,
  type CubeSpaceApi,
  type DraftRes,
  type FeedbackReq,
  type Library,
  type LedPic,
  type PadCube,
  type SampleWhy,
  type Slot,
  type Snapshot,
  type Usage,
  type UsageDraft,
  type WindowCommand,
} from "@cubespace/protocol";
import { switchMode } from "./bind";
import { CloudFail, DRAFT_MS, type Cloud } from "./cloud";
import { draftHash } from "./plan";
import { prune } from "./picker";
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
  padCubes(): PadCube[]; // 패드가 아는 큐브(등록 여부와 상관없이)
  tryPair(): void; // 장치 추가 중이면 확인점 위 미등록 큐브 하나를 등록한다(padLink)
  find(mac4: string): boolean; // 패드에 큐브 찾기를 보낸다. 패드가 붙어 있지 않으면 false
  command(hwnd: string, cmd: WindowCommand): void;
  skills: { install(id: string): Promise<void>; importLocal(): number }; // 스킬 받기 · 내 PC에서 불러오기(skills.ts)
  account: { connect(): Promise<string>; disconnect(): Promise<void> }; // ChatGPT 계정 연결 · 끊기(account.ts)
  isDir(path: string): boolean; // 작업 폴더가 있는가
  cloud: Pick<Cloud, "on" | "draft" | "feedback" | "share" | "setShare" | "syncLibrary">; // 서버. 꺼져 있으면 on이 false
  library: () => Library; // 지금 쓰는 라이브러리(서버 초안의 스킬 id 검사용)
};

export const battLevel = (pct: number | null): BattLevel =>
  pct === null || pct > 30 ? "ok" : pct > 10 ? "low30" : "low10";

export function createApi(store: Store, side: Side): CubeSpaceApi {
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
    // 패드의 두 번 두드림과 같은 규칙(bind.ts switchMode)
    setMode(slot, mode) {
      let hwnd = null as string | null;
      const result = change(slot, (s, c) => (hwnd = switchMode(s, c, mode)));
      if (hwnd) side.command(hwnd, "minOnly");
      return result;
    },
    findCube(slot) {
      const c = store.get().cubes.find((x) => x.slot === slot);
      if (!c) return Promise.reject(new Error(`슬롯 ${slot}에 큐브 없음`));
      if (c.link === "down" || !side.find(c.mac4)) return Promise.reject(new Error("연결이 끊겨 있어 찾을 수 없어요"));
      return Promise.resolve();
    },
    async draftUsage(purpose, size) {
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
        res = await side.cloud.draft({ purpose: p, size, log, consent: log && side.cloud.share() }, until);
      } catch (e) {
        return sample(e instanceof CloudFail ? e.why : "down");
      }
      // 서버가 새 라이브러리로 만들었으면 먼저 받는다. 못 받아도 지금 것으로 검사한다
      if (res.libraryVersion !== side.library().version) await side.cloud.syncLibrary(until);
      const d = draftFrom(store.get().frames, res.draft, p, size, live());
      if (!d) return sample("bad");
      return {
        ...d,
        from: "server",
        plan: { id: res.planId, promptVersion: res.promptVersion, hash: draftHash(d) },
      };
    },
    saveUsage(draft, id) {
      if (draft.led !== undefined && !checkPic(draft.led)) return Promise.reject(new Error("그림 모양이 틀림"));
      const name = draft.name.trim().slice(0, NAME_MAX) || "이름 없는 프리셋";
      const s0 = store.get();
      if (id !== undefined && !s0.usages.some((u) => u.id === id))
        return Promise.reject(new Error("없는 프리셋이에요"));
      if (s0.usages.some((u) => u.name === name && u.id !== id))
        return Promise.reject(new Error("같은 이름의 프리셋이 있어요. 이름을 바꿔 주세요"));
      if (!s0.frames.some((f) => f.id === draft.frame)) return Promise.reject(new Error("틀을 찾을 수 없어요"));
      if (!stagesMatchFrame(s0.frames, draft)) return Promise.reject(new Error("과정이 틀과 달라요"));
      const stages = stagesOf(s0.frames, draft);
      let saved = id ?? "";
      store.change((s) => {
        const old = s.usages.find((u) => u.id === id);
        seeIds(s.usages);
        saved = old?.id ?? `u${++topId}`;
        const plan = cleanPlan(draft.plan) ?? old?.plan;
        const next: Usage & Pick<UsageDraft, "from" | "why"> = {
          ...draft,
          name,
          stages,
          id: saved,
          version: (old?.version ?? 0) + 1,
          savedAt: Date.now(),
        };
        delete next.from; // 초안에만 있는 칸은 저장하지 않는다
        delete next.why;
        if (plan) next.plan = plan;
        else delete next.plan;
        if (old) s.usages[s.usages.indexOf(old)] = next;
        else s.usages.push(next);
        // 틀이 바뀌어 사라진 과정을 가리키는 줄을 뺀다
        for (const c of s.cubes) pruneSettings(s.usages, c);
        prune(s);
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
          prune(s);
        }),
      ),
    addCubeSetting(slot, setting) {
      const s0 = store.get();
      const u = s0.usages.find((x) => x.id === setting.usage);
      if (!u || (setting.stage !== "all" && !u.stages.some((x) => x.key === setting.stage)))
        return Promise.reject(new Error("없는 용도나 단계예요"));
      // 저장 파일의 프리셋은 틀을 모르거나 과정이 틀과 달라도 남겨 두므로 담기에서 막는다
      if (!s0.frames.some((f) => f.id === u.frame)) return Promise.reject(new Error("틀을 찾을 수 없어요"));
      if (!stagesMatchFrame(s0.frames, u)) return Promise.reject(new Error("프리셋의 과정이 틀과 달라요"));
      return change(slot, (s, c) => {
        if (!c.settings.some((x) => x.usage === setting.usage && x.stage === setting.stage))
          c.settings.push({ ...setting });
        prune(s);
      });
    },
    removeCubeSetting: (slot, usage) =>
      change(slot, (s, c) => {
        filterSettings(c, (x) => x.usage !== usage);
        prune(s);
      }),
    installSkill: (id) => side.skills.install(id),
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
      return done(() => store.change((s) => setPic(s.led.apps, app, pic)));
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
      const n = side.padCubes().filter((x) => x.link === "up" && !s0.cubes.some((c) => c.mac4 === x.id)).length;
      const total = Math.min(n, 6 - s0.cubes.length);
      store.change((s) => (s.pairing = total ? { total, done: [] } : null));
      side.tryPair();
      return Promise.resolve(total);
    },
    stopPairing: () => done(() => store.change((s) => (s.pairing = null))),
    // 검사와 쓰기를 한 번의 change 안에서 끝낸다: 같은 큐브에 둘이 와도 뒤의 것은 "이미 일하는 중"으로 거절된다
    startAi: (slot, task) =>
      change(slot, (s, c) => {
        if (!task.trim()) throw new Error("할 일을 적어 주세요");
        if (s.account.state === "none") throw new Error("이 PC에 Codex가 없어요");
        if (s.account.state !== "on") throw new Error("ChatGPT 계정을 연결해 주세요");
        const dir = s.settings.prefs.workDir;
        if (!dir) throw new Error("작업 폴더를 골라 주세요");
        if (!side.isDir(dir)) throw new Error("작업 폴더를 찾을 수 없어요");
        startAi(s, c, task);
      }),
    stopAi: (slot) => change(slot, (_, c) => stopAi(c)),
    answerAi: (slot, yes) =>
      change(slot, (_, c) => {
        if (c.ai?.phase !== "ask") throw new Error("AI가 묻고 있지 않아요");
        answerAi(c, yes);
      }),
    unregisterCube: (slot) =>
      change(slot, (s, c) => {
        for (const w of s.windows) if (w.owner === c.name) w.owner = null;
        s.cubes = s.cubes.filter((x) => x !== c);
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
            ? { planId: u.plan.id, promptVersion: u.plan.promptVersion, edited: draftHash(u) !== u.plan.hash }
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
