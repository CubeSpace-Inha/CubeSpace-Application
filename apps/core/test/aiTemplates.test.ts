import { mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { DEFAULT_FRAMES, draftFromSample } from "@cubespace/protocol";
import { attachPersist, DATA_FILE } from "../src/persist";
import { createStore } from "../src/store";
import { setup, noCloud } from "./rig";
import { presetTestApi } from "./presetApi";

it("AI 템플릿은 원문과 설정을 재시작 후 복원하며 프리셋을 생성하지 않는다", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cs-templates-"));
  try {
    const store = createStore();
    attachPersist(store, dir);
    const api = presetTestApi(store);
    const draft = draftFromSample(DEFAULT_FRAMES, "주간 보고", "big");
    draft.runSettings = { effort: "high", stageMinutes: 15, webSearch: false };
    draft.stages[0]!.tasks = ["결정 사항은  원문 그대로 적는다."];
    await api.saveAiTemplate("보고서", draft);
    await expect(api.saveAiTemplate(" 보고서 ", draft)).rejects.toThrow("같은 이름");
    const expected = structuredClone(store.get().aiTemplates);
    expect(expected[0]).toMatchObject({ name: "보고서", runSettings: draft.runSettings, stages: draft.stages });
    draft.stages[0]!.tasks[0] = "다른 지시";
    expect(store.get().usages).toHaveLength(0);
    const restored = createStore();
    expect(attachPersist(restored, dir)).toBe(true);
    expect(restored.get().aiTemplates).toEqual(expected);
    const file = join(dir, DATA_FILE);
    const old = JSON.parse(readFileSync(file, "utf8"));
    delete old.aiTemplates;
    writeFileSync(file, JSON.stringify(old));
    const legacy = createStore();
    expect(attachPersist(legacy, dir)).toBe(true);
    expect(legacy.get().aiTemplates).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("기본 지침은 내 사본에서 설정하고 수정을 자동 반영하며 연결 없이 재시작·해제할 수 있다", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cs-guide-default-"));
  const guide = { id: "545d4a84-8e21-46e6-8407-58e36f59a105", name: "작성 규칙", body: "# 원칙\n\n결과부터 적는다." };
  const foreign = { ...guide, id: "19bf3608-da5d-4053-8993-238de5b999c2" };
  const item = { ...guide, published: false, imports: 0 };
  try {
    const { api, store } = setup({
      cloud: {
        ...noCloud,
        guideLibrary: async (command) => {
          if (command.kind === "save") Object.assign(item, command.guide);
          return { mine: [{ ...item }], popular: [{ ...foreign, published: true, imports: 2 }] };
        },
      },
    });
    attachPersist(store, dir);
    await api.guideLibrary({ kind: "list" });
    await expect(api.setDefaultGuide(foreign)).rejects.toThrow("내 보관함");
    await api.setDefaultGuide({ ...guide, body: "화면에 남은 오래된 사본" });
    expect(store.get().defaultGuide).toEqual(guide);
    const edited = { ...guide, body: "## 작성 원칙\n\n근거를 함께 적는다." };
    await api.guideLibrary({ kind: "save", guide: edited });
    expect(store.get().defaultGuide).toEqual(edited);
    const restored = setup();
    attachPersist(restored.store, dir);
    expect(restored.store.get().defaultGuide).toEqual(edited);
    await restored.api.setDefaultGuide(null);
    expect(restored.store.get().defaultGuide).toBeUndefined();
    expect(JSON.parse(readFileSync(join(dir, DATA_FILE), "utf8"))).not.toHaveProperty("defaultGuide");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
