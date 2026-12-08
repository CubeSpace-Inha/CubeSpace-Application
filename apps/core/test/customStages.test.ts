import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { DEFAULT_FRAMES, draftFromSample } from "@cubespace/protocol";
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
