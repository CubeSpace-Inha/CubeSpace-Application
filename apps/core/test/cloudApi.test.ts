import { presetTestApi } from "./presetApi";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_FRAMES,
  draftFromSample,
  type DraftReq,
  type DraftRes,
  type FeedbackReq,
  type Library,
  type SampleWhy,
  type UsageDraft,
} from "@cubespace/protocol";
import type { Side } from "../src/api";
import { CloudFail, DRAFT_MS } from "../src/cloud";
import { DEFAULT_LIBRARY } from "../src/library";
import { catalogSkill } from "../src/skills/catalog";
import { draftHash } from "../src/plan";
import { noCloud, rig } from "./rig";

const NEW_SKILL = "new-live-skill";
const newer: Library = {
  ...DEFAULT_LIBRARY,
  version: "v2",
  skills: [...DEFAULT_LIBRARY.skills, { ...DEFAULT_LIBRARY.skills[0]!, id: NEW_SKILL }],
};

// 서버가 줄 초안: 견본 틀에 맞춰 첫 과정에 스킬 하나를 단다
const serverDraft = (skill: string): UsageDraft => {
  const d = draftFromSample(DEFAULT_FRAMES, "서버 초안", "big");
  d.stages[0]!.skills = [skill];
  return d;
};

type Calls = { draft: { req: DraftReq; until: number }[]; sync: (number | undefined)[]; fb: FeedbackReq[] };

function fakeCloud(o: { on?: boolean; share?: boolean; res?: () => Promise<DraftRes>; swap?: () => void } = {}) {
  const calls: Calls = { draft: [], sync: [], fb: [] };
  const cloud: Side["cloud"] = {
    ...noCloud,
    on: o.on ?? true,
    share: () => o.share ?? false,
    draft: (req, until) => (calls.draft.push({ req, until }), o.res!()),
    syncLibrary: (until) => (calls.sync.push(until), o.swap?.(), Promise.resolve()),
    feedback: (r) => void calls.fb.push(r),
  };
  return { cloud, calls };
}

const res = (d: UsageDraft, libraryVersion = "default"): DraftRes => ({
  planId: "plan1",
  promptVersion: "pv1",
  libraryVersion,
  draft: d,
});

describe("초안과 클라우드", () => {
  let lib: Library;
  beforeEach(() => {
    lib = DEFAULT_LIBRARY;
  });
  afterEach(() => vi.useRealTimers());

  const make = async (c: Side["cloud"]) => {
    const r = await rig(
      {},
      {
        cloud: {
          ...c,
          async syncLibrary(until) {
            await c.syncLibrary(until);
            refresh();
          },
        },
        library: () => lib,
      },
    );
    const refresh = () =>
      r.store.change((s) => {
        s.skills = lib.skills.map((k) => catalogSkill(k, false));
      });
    refresh();
    return r;
  };
  const skillId = DEFAULT_LIBRARY.skills[0]!.id;

  it("클라우드가 꺼져 있으면 견본 초안과 off", async () => {
    const r = await make(fakeCloud({ on: false }).cloud);
    const d = await r.api.draftUsage("무언가", "big");
    expect(d.from).toBe("sample");
    expect(d.why).toBe("off");
  });

  it("서버 초안은 from server와 plan(hash = draftHash)을 달고 온다", async () => {
    const { cloud } = fakeCloud({ res: () => Promise.resolve(res(serverDraft(skillId))) });
    const r = await make(cloud);
    const d = await r.api.draftUsage("서버 초안", "big");
    expect(d.from).toBe("server");
    expect(d.plan).toEqual({ id: "plan1", promptVersion: "pv1", hash: draftHash(d) });
    expect(d.stages[0]!.skills).toEqual([skillId]);
  });

  it("Codex 연결 없이도 서버에서 두 단계를 받고 서버가 검토한 권한과 순서대로 저장한다", async () => {
    const d = serverDraft(skillId);
    d.stages = [
      { key: "ignored", title: "자료 조사", access: "read", tasks: ["출처 확인"], skills: [skillId] },
      { key: "ignored2", title: "결론", access: "write", tasks: ["결론 작성"], skills: [] },
    ];
    const { cloud } = fakeCloud({ res: () => Promise.resolve(res(d)) });
    const r = await make(cloud);
    r.store.change((s) => {
      s.account.state = "off";
    });
    const generated = await r.api.draftUsage("조사 보고서", "big");
    expect(generated.from).toBe("server");
    expect(generated.stages.map((s) => [s.title, s.access])).toEqual([
      ["자료 조사", "read"],
      ["결론", "write"],
    ]);
    await expect(r.api.reviewUsage(generated)).rejects.toThrow(/연결/);
    const api = presetTestApi(r.store);
    const id = await api.reviewAndSave(generated);
    expect(r.store.get().usages.find((u) => u.id === id)).toMatchObject({
      plan: generated.plan,
      stages: generated.stages,
    });
  });

  it.each<SampleWhy>(["down", "limit", "bad"])(
    "서버가 %s로 실패하면 견본과 그 까닭이고 거절하지 않는다",
    async (why) => {
      const { cloud } = fakeCloud({ res: () => Promise.reject(new CloudFail(why)) });
      const r = await make(cloud);
      const d = await r.api.draftUsage("무언가", "big");
      expect(d).toMatchObject({ from: "sample", why });
    },
  );

  it.each(["hidden", "revoked"] as const)("서버가 실패해 견본으로 돌아가도 %s 스킬은 싣지 않는다", async (state) => {
    const id = "anthropics-skills-frontend-design";
    const purpose = "React와 TypeScript로 만드는 웹 앱 개발";
    expect(draftFromSample(DEFAULT_FRAMES, purpose, "big").stages.flatMap((x) => x.skills)).toContain(id);
    lib = { ...DEFAULT_LIBRARY, skills: DEFAULT_LIBRARY.skills.map((k) => (k.id === id ? { ...k, state } : k)) };
    const { cloud } = fakeCloud({ res: () => Promise.reject(new CloudFail("down")) });
    const d = await (await make(cloud)).api.draftUsage(purpose, "big");
    expect(d).toMatchObject({ from: "sample", why: "down" });
    expect(d.stages.flatMap((x) => x.skills)).not.toContain(id);
  });

  it("라이브러리 판이 다르면 먼저 받고 검사한다", async () => {
    const { cloud, calls } = fakeCloud({
      res: () => Promise.resolve(res(serverDraft(NEW_SKILL), "v2")),
      swap: () => void (lib = newer),
    });
    const r = await make(cloud);
    const d = await r.api.draftUsage("서버 초안", "big");
    expect(calls.sync).toHaveLength(1);
    expect(d.from).toBe("server");
    expect(d.stages[0]!.skills).toEqual([NEW_SKILL]);
  });

  it("차단한 스킬은 서버 추천에서 제거하고 사용자 작업 폴더는 전송하지 않는다", async () => {
    const { cloud, calls } = fakeCloud({ res: () => Promise.resolve(res(serverDraft(skillId))) });
    const r = await make(cloud);
    r.store.change((s) => {
      s.settings.prefs.blockedSkills = [skillId];
    });
    const d = await r.api.draftUsage("서버 초안", "big", { workDir: "/private/local" });
    expect(d.runSettings?.workDir).toBe("/private/local");
    expect(d.stages.flatMap((st) => st.skills)).not.toContain(skillId);
    expect(calls.draft[0]!.req).toEqual({
      purpose: "서버 초안",
      size: "big",
      customStages: true,
      log: false,
      consent: false,
    });
  });

  describe("단계별 모델과 생각 세기", () => {
    const catalog = [
      { model: "gpt-fast", name: "Fast", isDefault: true, defaultEffort: "low", efforts: ["low", "medium"] },
      { model: "gpt-deep", name: "Deep", isDefault: false, defaultEffort: "high", efforts: ["high", "xhigh"] },
    ];
    const staged = (...picks: [string | undefined, string | undefined][]) => {
      const d = serverDraft(skillId);
      d.stages = picks.map(([model, effort], i) => ({
        key: `s${i}`,
        title: `단계 ${i}`,
        access: "read",
        tasks: ["할 일"],
        skills: [],
        ...(model && { model }),
        ...(effort && { effort }),
      }));
      return d;
    };
    const makeWith = async (d: UsageDraft, list: () => Promise<typeof catalog>) => {
      const f = fakeCloud({ res: () => Promise.resolve(res(d)) });
      const r = await rig({}, { cloud: f.cloud, library: () => lib, listAiModels: list });
      return { ...r, calls: f.calls };
    };

    it("목록에 없는 모델과 지원하지 않는 세기는 지운다", async () => {
      const d = staged(["gpt-fast", "medium"], ["gpt-deep", "low"], ["gpt-gone", "high"], [undefined, "high"]);
      const r = await makeWith(d, () => Promise.resolve(catalog));
      const out = await r.api.draftUsage("서버 초안", "big");
      expect(r.calls.draft[0]!.req.models).toEqual([
        { model: "gpt-fast", efforts: ["low", "medium"] },
        { model: "gpt-deep", efforts: ["high", "xhigh"] },
      ]);
      expect(out.stages.map((s) => [s.model, s.effort])).toEqual([
        ["gpt-fast", "medium"],
        ["gpt-deep", undefined],
        [undefined, undefined],
        [undefined, undefined],
      ]);
    });

    it("서버 한도를 넘는 목록은 버리고 자른 뒤 보낸다", async () => {
      const many = Array.from({ length: 35 }, (_, i) => ({
        model: `m${i}`,
        name: `M${i}`,
        isDefault: i === 0,
        defaultEffort: "low",
        efforts: ["low"],
      }));
      const odd = [
        { model: "has space", name: "a", isDefault: false, defaultEffort: "low", efforts: ["low"] },
        { model: "x".repeat(81), name: "b", isDefault: false, defaultEffort: "low", efforts: ["low"] },
        {
          model: "wide",
          name: "c",
          isDefault: false,
          defaultEffort: "low",
          efforts: ["minimal", "low", "low", "high", "ultra", "bad word"],
        },
      ];
      const r = await makeWith(staged([undefined, undefined]), () => Promise.resolve([...odd, ...many]));
      await r.api.draftUsage("서버 초안", "big");
      const sent = r.calls.draft[0]!.req.models!;
      expect(sent).toHaveLength(30);
      expect(sent[0]).toEqual({ model: "wide", efforts: ["low", "high"] });
      expect(sent.some((m) => /\s/.test(m.model) || m.model.length > 80)).toBe(false);
    });

    it("목록이 비었거나 조회가 실패하면 models를 빼고 단계 값도 남기지 않는다", async () => {
      for (const list of [() => Promise.resolve([]), () => Promise.reject(new Error("x"))]) {
        const r = await makeWith(staged(["gpt-fast", "low"]), list);
        const out = await r.api.draftUsage("서버 초안", "big");
        expect(r.calls.draft[0]!.req).not.toHaveProperty("models");
        expect(out.stages[0]).not.toHaveProperty("model");
        expect(out.stages[0]).not.toHaveProperty("effort");
      }
    });

    it("작업 설정에 모델이나 세기가 있으면 목록을 부르지 않고 models도 보내지 않는다", async () => {
      const list = vi.fn(() => Promise.resolve(catalog));
      const r = await makeWith(staged([undefined, undefined]), list);
      const out = await r.api.draftUsage("서버 초안", "big", { model: "gpt-deep" });
      expect(list).not.toHaveBeenCalled();
      expect(r.calls.draft[0]!.req).not.toHaveProperty("models");
      expect(out.runSettings?.model).toBe("gpt-deep");
    });

    it("옛 서버가 단계에 값을 주지 않아도 초안이 된다", async () => {
      const r = await makeWith(staged([undefined, undefined]), () => Promise.resolve(catalog));
      const out = await r.api.draftUsage("서버 초안", "big");
      expect(out.from).toBe("server");
      expect(out.stages[0]).not.toHaveProperty("model");
    });
  });

  it("판이 같으면 라이브러리를 받지 않는다", async () => {
    const { cloud, calls } = fakeCloud({ res: () => Promise.resolve(res(serverDraft(skillId))) });
    await (await make(cloud)).api.draftUsage("서버 초안", "big");
    expect(calls.sync).toHaveLength(0);
  });

  it("초안 요청에는 현재 기본 지침의 본문만 담는다", async () => {
    const { cloud, calls } = fakeCloud({ res: () => Promise.resolve(res(serverDraft(skillId))) });
    const r = await make(cloud);
    r.store.change((s) => {
      s.defaultGuide = { id: "private-id", name: "private-name", body: "# 지침" };
    });
    await r.api.draftUsage("서버 초안", "big");
    expect(calls.draft[0]!.req).toMatchObject({ purpose: "서버 초안", defaultGuide: "# 지침" });
    expect(JSON.stringify(calls.draft[0]!.req)).not.toContain("private-");
  });

  it("draftUsage는 cloud.draft와 syncLibrary에 같은 until(시작 + 90초)을 넘긴다", async () => {
    const { cloud, calls } = fakeCloud({ res: () => Promise.resolve(res(serverDraft(skillId), "v2")) });
    const r = await make(cloud);
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    await r.api.draftUsage("서버 초안", "big");
    expect(calls.draft[0]!.until).toBe(1_000_000 + DRAFT_MS);
    expect(calls.sync).toEqual([1_000_000 + DRAFT_MS]);
  });

  it("서버 초안이 틀과 맞지 않으면 견본(bad)", async () => {
    const broken = { ...serverDraft(skillId), frame: "없는틀" } as UsageDraft;
    const { cloud } = fakeCloud({ res: () => Promise.resolve(res(broken)) });
    const d = await (await make(cloud)).api.draftUsage("서버 초안", "big");
    expect(d).toMatchObject({ from: "sample", why: "bad" });
  });

  it("사용 기록 모으기가 꺼져 있으면 log · consent 모두 false, 켜고 share도 켜면 둘 다 true, share만 켜지면 consent false", async () => {
    const sent = async (usageLog: boolean, share: boolean) => {
      const { cloud, calls } = fakeCloud({ share, res: () => Promise.resolve(res(serverDraft(skillId))) });
      const r = await make(cloud);
      await r.api.setPrefs({ usageLog });
      await r.api.draftUsage("서버 초안", "small");
      return calls.draft[0]!.req;
    };
    expect(await sent(false, false)).toEqual({
      purpose: "서버 초안",
      size: "small",
      customStages: true,
      log: false,
      consent: false,
    });
    expect(await sent(true, true)).toMatchObject({ log: true, consent: true });
    expect(await sent(false, true)).toMatchObject({ log: false, consent: false });
    expect(await sent(true, false)).toMatchObject({ log: true, consent: false });
  });

  it("sendFeedback는 cloud.feedback에 요청을 넘긴다", async () => {
    const { cloud, calls } = fakeCloud({ res: () => Promise.reject(new CloudFail("down")) });
    const r = await make(cloud);
    r.store.change((s) => {
      s.cubes[1]!.mode = "ai";
      s.cubes[1]!.ai = {
        phase: "done",
        task: "일",
        step: 6,
        usage: "u1",
        stage: "all",
        name: "프리셋",
        frame: "dev",
        frameVersion: 1,
        stages: [],
        at: 0,
        flow: [],
        workDir: "/work",
        read: [{ id: "s1", version: 2 }],
      };
    });
    await r.api.sendFeedback(1, [{ skill: "s1", kind: "good" }]);
    expect(calls.fb).toHaveLength(1);
    expect(calls.fb[0]!.items).toEqual([{ skill: "s1", kind: "good", version: 2 }]);
  });

  it("서버 초안을 고치지 않고 저장하면 평가의 edited가 false다", async () => {
    // 이름이 비어 용도 글 앞 18자로 짓고, 그 18번째 글자가 공백이다
    const { cloud, calls } = fakeCloud({ res: () => Promise.resolve(res({ ...serverDraft(skillId), name: "" })) });
    const r = await make(cloud);
    const d = await r.api.draftUsage(`${"가".repeat(17)} 나머지 용도`, "big");
    expect(d.from).toBe("server");
    const id = await presetTestApi(r.store).reviewAndSave(d);
    r.store.change((s) => {
      s.cubes[1]!.mode = "ai";
      s.cubes[1]!.ai = {
        phase: "done",
        task: "일",
        step: 6,
        usage: id,
        stage: "all",
        name: "프리셋",
        frame: d.frame,
        frameVersion: 1,
        stages: [],
        at: 0,
        flow: [],
        workDir: "/work",
        read: [{ id: "s1", version: 2 }],
      };
    });
    await r.api.sendFeedback(1, [{ skill: "s1", kind: "good" }]);
    expect(calls.fb[0]).toMatchObject({ planId: "plan1", edited: false });
  });
});
