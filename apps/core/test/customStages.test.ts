import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { DEFAULT_FRAMES, draftFromSample } from "@cubespace/protocol";
import { createPresetAssistant } from "../src/presetAssistant";
import { attachPersist } from "../src/persist";
import { seedDev } from "../src/seed";
import { createStore } from "../src/store";
import { presetTestApi } from "./presetApi";

it.each([2, 5])("확정한 %i단계를 다시 열면 큐브의 배정과 전체·개별 실행 권한이 유지된다", async (count) => {
  const dir = mkdtempSync(join(tmpdir(), "cs-stages-"));
  try {
    const store = createStore();
    attachPersist(store, dir);
    seedDev(store);
    const draft = draftFromSample(DEFAULT_FRAMES, "확정 검증", "big");
    draft.stages = Array.from({ length: count }, (_, i) => ({
      key: i ? `custom-${i}` : "plan",
      title: `단계 ${i + 1}`,
      tasks: ["확인"],
      skills: [],
      access: i ? "read" : "write",
    }));
    const api = presetTestApi(store);
    const id = await api.reviewAndSave(draft);
    await api.selectCubePreset(0, id, "custom-1");
    await api.setPrefs({ workDir: dir });

    const restarted = createStore();
    attachPersist(restarted, dir);
    const next = presetTestApi(restarted);
    restarted.change((s) => {
      const c = s.cubes[0]!;
      expect(c.settings).toEqual([{ usage: id, stage: "custom-1" }]);
      Object.assign(c, { mode: "ai", xy: [1, 1], link: "up" });
      s.pad.session = "up";
      s.account.state = "on";
    });
    const stages = () => restarted.get().cubes[0]!.ai?.stages.map((x) => [x.key, x.access]);
    await next.startAi(0, "후속 단계");
    expect(stages()).toEqual([["custom-1", "read"]]);
    await next.stopAi(0);
    await next.selectCubePreset(0, id, "all");
    await next.startAi(0, "전체 작업");
    expect(stages()).toEqual(draft.stages.map((x) => [x.key, x.access]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const withSettings = (count = 2) => {
  const draft = draftFromSample(DEFAULT_FRAMES, "단계 설정", "big");
  draft.stages = Array.from({ length: count }, (_, i) => ({
    key: i ? `custom-${i}` : "plan",
    title: `단계 ${i + 1}`,
    tasks: ["확인"],
    skills: [],
    access: "read" as const,
    ...(i === 0 && { model: "gpt-x", effort: "high" }),
  }));
  return draft;
};

it("저장 · 다시 열기에서 단계 model · effort가 남는다", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cs-stages-"));
  try {
    const store = createStore();
    attachPersist(store, dir);
    seedDev(store);
    const id = await presetTestApi(store).reviewAndSave(withSettings());
    const restarted = createStore();
    attachPersist(restarted, dir);
    const stages = restarted.get().usages.find((u) => u.id === id)!.stages;
    expect(stages[0]).toMatchObject({ model: "gpt-x", effort: "high" });
    expect(stages[1]).not.toHaveProperty("model");
    expect(stages[1]).not.toHaveProperty("effort");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("옛 저장본(두 값 없음)도 다시 열어 실행된다", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cs-stages-"));
  try {
    const store = createStore();
    attachPersist(store, dir);
    seedDev(store);
    const draft = withSettings();
    delete draft.stages[0]!.model;
    delete draft.stages[0]!.effort;
    const id = await presetTestApi(store).reviewAndSave(draft);
    await presetTestApi(store).selectCubePreset(0, id, "all");
    const restarted = createStore();
    attachPersist(restarted, dir);
    const next = presetTestApi(restarted);
    restarted.change((s) => {
      Object.assign(s.cubes[0]!, { mode: "ai", xy: [1, 1], link: "up" });
      s.pad.session = "up";
      s.account.state = "on";
      s.settings.prefs.workDir = dir;
    });
    await next.startAi(0, "옛 저장본");
    const stages = restarted.get().cubes[0]!.ai!.stages;
    expect(stages.map((x) => x.key)).toEqual(["plan", "custom-1"]);
    expect(stages[0]).not.toHaveProperty("model");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("첨삭이 단계를 고쳐도 model · effort를 지킨다", async () => {
  const d = withSettings();
  const revise = vi.fn(async () => ({
    promptVersion: "v",
    revision: {
      reply: "고쳤어요",
      name: null,
      purpose: null,
      removeKeys: [],
      priorities: null,
      stageOrder: null,
      stageEdits: [{ key: "plan", title: "새 이름", access: "write", tasks: ["다시"], skills: null }],
    },
  }));
  const review = vi.fn(async () => ({ promptVersion: "v", errors: [], suggestions: [] }));
  const a = createPresetAssistant({ revise, review });
  const out = await a.revise(d, [], []);
  expect(out.draft!.stages[0]).toMatchObject({ title: "새 이름", model: "gpt-x", effort: "high" });
});

it("검토 · 첨삭 요청 본문 단계에는 model · effort가 없다", async () => {
  const d = withSettings();
  const bodies: unknown[] = [];
  const revise = vi.fn(async (body: unknown) => {
    bodies.push(body);
    return { promptVersion: "v", revision: { reply: "?", stageEdits: [] } };
  });
  const review = vi.fn(async (body: unknown) => {
    bodies.push(body);
    return { promptVersion: "v", errors: [], suggestions: [] };
  });
  const a = createPresetAssistant({ revise, review });
  await a.revise(d, [], []).catch(() => undefined);
  await a.review(d, []);
  expect(bodies).toHaveLength(2);
  const sent = JSON.stringify(bodies);
  expect(sent).not.toContain("gpt-x");
  expect(sent).not.toContain('"model"');
  expect(sent).not.toContain('"effort"');
});
