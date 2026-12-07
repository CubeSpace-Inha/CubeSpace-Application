import { createHash } from "node:crypto";
import { presetTestApi } from "./presetApi";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_FRAMES, type FeedbackReq, type UsageDraft } from "@cubespace/protocol";
import type { Side } from "../src/api";
import { draftHash } from "../src/plan";
import { noCloud, rig } from "./rig";

// 요청을 모으는 가짜 cloud
function fakeCloud(on = true) {
  const reqs: FeedbackReq[] = [];
  const shares: boolean[] = [];
  const cloud: Side["cloud"] = {
    ...noCloud,
    on,
    feedback: (r) => void reqs.push(r),
    setShare: (v) => void shares.push(v),
  };
  return { cloud, reqs, shares };
}

const draft = (): UsageDraft => ({
  name: "평가 프리셋",
  purpose: "",
  frame: "dev",
  priorities: ["꼼꼼함"],
  flags: [],
  stages: DEFAULT_FRAMES.find((f) => f.id === "dev")!.stages.map(({ key, title, access }) => ({
    key,
    title,
    access,
    tasks: [`${title} 할 일`],
    skills: [],
  })),
});

type R = Awaited<ReturnType<typeof rig>>;

// 큐브 B(슬롯 1)의 작업을 끝난 것으로 만든다
// (AI 모드이고 지금 줄이 시킨 줄이어야 core가 작업을 지우지 않는다)
const finish = (r: R, usage = "u1", read = [{ id: "s1", version: 2 }]) =>
  r.store.change((s) => {
    s.cubes[1]!.mode = "ai";
    s.cubes[1]!.ai = {
      phase: "done",
      task: "일",
      step: 6,
      usage,
      stage: "all",
      name: "프리셋",
      frame: "dev",
      frameVersion: 1,
      stages: [],
      at: 0,
      flow: [],
      workDir: "/work",
      read,
    };
  });

describe("스킬 평가와 동의", () => {
  let c: ReturnType<typeof fakeCloud>;
  let r: R;
  beforeEach(async () => {
    c = fakeCloud();
    r = await rig({}, { cloud: c.cloud });
  });

  it("sendFeedback는 읽은 스킬의 판과 틀 판, 계획 id와 고쳤음을 싣는다", async () => {
    const d = draft();
    const plan = { id: "plan1", promptVersion: "pv1", hash: draftHash(d) };
    const id = await presetTestApi(r.store).reviewAndSave({ ...d, plan });
    const edited = draft();
    edited.stages[0]!.tasks = ["고친 할 일"];
    await presetTestApi(r.store).reviewAndSave(edited, id);
    r.store.change((s) => {
      s.cubes[1]!.settings = [{ usage: id, stage: "all" }];
    });
    finish(r, id);
    await r.api.sendFeedback(1, [{ skill: "s1", kind: "good" }]);
    expect(c.reqs).toHaveLength(1);
    expect(c.reqs[0]).toMatchObject({
      frame: "dev",
      frameVersion: 1,
      planId: "plan1",
      promptVersion: "pv1",
      edited: true,
      items: [{ skill: "s1", kind: "good", version: 2 }],
    });
    expect(c.reqs[0]!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(r.store.get().cubes[1]!.ai?.rated).toBe(true);
  });

  it("새 초안의 단계 이름 변경을 편집으로 세고 이전 형식의 해시는 기존 기준을 유지한다", async () => {
    const d = draft();
    const oldHash = createHash("sha256")
      .update(JSON.stringify([d.name, d.priorities, d.stages.map((s) => [s.tasks, s.skills])]))
      .digest("hex");
    const api = presetTestApi(r.store);
    for (const [i, hash] of [draftHash(d), oldHash].entries()) {
      const id = await api.reviewAndSave({ ...d, plan: { id: "plan1", promptVersion: "v1", hash } });
      const changed = structuredClone(d);
      changed.stages[0]!.title = "요청 정리";
      await api.reviewAndSave(changed, id);
      finish(r, id);
      await r.api.sendFeedback(1, [{ skill: "s1", kind: "good" }]);
      expect(c.reqs.at(-1)?.edited).toBe(i === 0);
      await api.deleteUsage(id);
    }
  });

  it("항목의 다른 칸은 서버로 가지 않는다", async () => {
    finish(r);
    const extra = { skill: "s1", kind: "good", task: "비밀" } as const;
    await r.api.sendFeedback(1, [extra]);
    expect(c.reqs[0]!.items).toEqual([{ skill: "s1", kind: "good", version: 2 }]);
  });

  it("클라우드가 꺼져 있으면 거절한다", async () => {
    const off = fakeCloud(false);
    const t = await rig({}, { cloud: off.cloud });
    finish(t);
    await expect(t.api.sendFeedback(1, [{ skill: "s1", kind: "good" }])).rejects.toThrow("서버를 쓰지 않는 설정이에요");
    expect(off.reqs).toEqual([]);
  });

  it("한 작업에 한 번만 보낸다", async () => {
    finish(r);
    await r.api.sendFeedback(1, [{ skill: "s1", kind: "good" }]);
    await expect(r.api.sendFeedback(1, [{ skill: "s1", kind: "bad" }])).rejects.toThrow("이미 평가를 보냈어요");
    expect(c.reqs).toHaveLength(1);
  });

  it("setShare는 사용 기록 모으기가 꺼져 있으면 켜기를 거절한다", async () => {
    r.store.change((s) => (s.settings.prefs.usageLog = false));
    await expect(r.api.setShare(true)).rejects.toThrow("사용 기록 모으기를 먼저 켜 주세요");
    await r.api.setShare(false);
    expect(c.shares).toEqual([false]);
    r.store.change((s) => (s.settings.prefs.usageLog = true));
    await r.api.setShare(true);
    expect(c.shares).toEqual([false, true]);
  });

  it("사용 기록 모으기를 끄면 동의도 끄고, 다시 켜도 동의는 꺼진 채다", async () => {
    await r.api.setPrefs({ usageLog: true });
    await r.api.setShare(true);
    await r.api.setPrefs({ usageLog: false });
    expect(c.shares).toEqual([true, false]);
    await r.api.setPrefs({ usageLog: true });
    expect(c.shares).toEqual([true, false]);
  });

  it("plan은 다시 저장해도 남는다", async () => {
    const d = draft();
    const plan = { id: "plan1", promptVersion: "pv1", hash: draftHash(d) };
    const id = await presetTestApi(r.store).reviewAndSave({ ...d, plan });
    await presetTestApi(r.store).reviewAndSave({ ...d, from: "sample", why: "off" }, id);
    expect(r.store.get().usages.find((u) => u.id === id)).toMatchObject({ plan });
    expect(r.store.get().usages.find((u) => u.id === id)).not.toHaveProperty("from");
    expect(r.store.get().usages.find((u) => u.id === id)).not.toHaveProperty("why");
  });
});
