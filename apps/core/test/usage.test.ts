import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_FRAMES,
  DEFAULT_PREFS,
  NAME_MAX,
  PAD_CHECK,
  PRESET_SAMPLES,
  type Cube,
  type FrameId,
  type Skill,
  type Snapshot,
  type UsageDraft,
} from "@cubespace/protocol";
import { applyFrames } from "../src/frames";
import { createLibrary } from "../src/library";
import { presetTestApi } from "./presetApi";
import { attachPersist, DATA_FILE, loadData, type Persisted } from "../src/persist";
import { createSkills } from "../src/skills";
import { seedDev, seedUsages } from "../src/seed";
import { usageItems } from "../src/picker";
import { createStore, emptySnapshot } from "../src/store";
import { fakeConn } from "./fakeConn";
import { A, B, defaultLibrary, rig, setup } from "./rig";

function draft(name: string, frame: FrameId = "dev"): UsageDraft {
  return {
    name,
    purpose: "",
    frame,
    priorities: ["꼼꼼함"],
    flags: [],
    stages: DEFAULT_FRAMES.find((f) => f.id === frame)!.stages.map(({ key, title, access }) => ({
      key,
      title,
      access,
      tasks: [`${title} 할 일`],
      skills: [],
    })),
  };
}

let dir: string;
let store: ReturnType<typeof createStore>;
let api: ReturnType<typeof presetTestApi>;
const cube = (slot: number) => store.get().cubes[slot]!;
function legacySettings(settings: Cube["settings"], current = 0) {
  store.change((s) => Object.assign(s.cubes[0]!, { settings, current }));
}

const readFile = () => JSON.parse(readFileSync(join(dir, DATA_FILE), "utf8")) as Persisted;

// 등록 · 복원 시험은 견본 없이 빈 store에 큐브 A 하나만 넣는다(패드 위, 창 모드)
const addCubeA = (st = store) =>
  st.change((s) => {
    const a: Cube = {
      slot: 0,
      name: "A",
      mac4: "A2:F0",
      link: "up",
      battPct: 80,
      battLevel: "ok",
      state: "idle",
      mode: "window",
      xy: [40, 60],
      window: null,
      icon: "heart",
      docked: false,
      charging: false,
      settings: [],
      current: 0,
      effort: 1,
    };
    s.cubes.push(a);
  });

// core index.ts와 같은 순서: 읽을 수 있는 저장 파일이 없을 때만 개발 견본을 넣는다
function boot() {
  const st = createStore();
  if (!attachPersist(st, dir)) {
    seedDev(st);
    seedUsages(st);
  }
  st.change((s) => applyFrames(s, DEFAULT_FRAMES));
  return { st, api: presetTestApi(st) };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-"));
  store = createStore();
  api = presetTestApi(store);
});

describe("용도 API", () => {
  beforeEach(() => seedDev(store));

  it("저장하면 판 1, id를 주고 다시 저장하면 id는 그대로이고 판 2", async () => {
    const id = await api.reviewAndSave(draft("웹 앱 개발"));
    expect(await api.reviewAndSave(draft("  웹 앱 개발 "), id)).toBe(id);
    const u = store.get().usages;
    expect(u).toHaveLength(1);
    expect(u[0]!.version).toBe(2);
    // 단계 파일 본문은 저장하지 않고 실행할 때 만든다
    expect(u[0]!.stages[0]).not.toHaveProperty("md");
    expect(u[0]!.stages[0]).not.toHaveProperty("sha256");
  });

  it("새로 저장할 때 같은 이름이 있으면 거절한다", async () => {
    await api.reviewAndSave(draft("웹 앱 개발"));
    await expect(api.reviewAndSave(draft("웹 앱 개발"))).rejects.toThrow(
      "같은 이름의 프리셋이 있어요. 이름을 바꿔 주세요",
    );
  });

  it("id를 주면 그 프리셋을 고쳐 판이 오르고 이름을 바꿀 수 있다", async () => {
    const id = await api.reviewAndSave(draft("가"));
    expect(await api.reviewAndSave({ ...draft("나"), priorities: ["쉬운 말"] }, id)).toBe(id);
    expect(store.get().usages[0]).toMatchObject({ id, name: "나", version: 2, priorities: ["쉬운 말"] });
  });

  it("고치면서 다른 프리셋의 이름으로 바꾸면 거절한다", async () => {
    await api.reviewAndSave(draft("가"));
    const id = await api.reviewAndSave(draft("나"));
    await expect(api.reviewAndSave(draft("가"), id)).rejects.toThrow("같은 이름의 프리셋이 있어요. 이름을 바꿔 주세요");
    expect(store.get().usages[1]!.name).toBe("나");
  });

  it("없는 id로 고치려 하면 거절한다", async () => {
    await expect(api.reviewAndSave(draft("가"), "zz")).rejects.toThrow("없는 프리셋");
  });

  it("이름이 비면 이름 없는 프리셋으로 저장한다", async () => {
    await api.reviewAndSave(draft("  "));
    expect(store.get().usages[0]!.name).toBe("이름 없는 프리셋");
  });

  it("과정을 줄이거나 순서를 바꿔 확정하고 빈 목록은 거절한다", async () => {
    const d = draft("가");
    const id = await api.reviewAndSave({ ...d, stages: d.stages.slice(0, 3) });
    expect(store.get().usages[0]!.stages.map((x) => x.key)).toEqual(["plan", "design", "implement"]);
    await api.reviewAndSave({ ...d, stages: [...d.stages].reverse() }, id);
    expect(store.get().usages[0]!.stages.map((x) => x.key)).toEqual(["review", "implement", "design", "plan"]);
    await expect(api.reviewAndSave({ ...d, stages: [] }, id)).rejects.toThrow(/단계/);
    expect(store.get().usages[0]!.version).toBe(2);
  });

  it("quick 초안은 과정 하나로 저장되고 전환 목록에 담긴다", async () => {
    attachPersist(store, dir);
    addCubeA();
    const id = await api.reviewAndSave(draft("간단", "quick"));
    const u = store.get().usages.find((x) => x.id === id)!;
    expect(u.stages).toHaveLength(1);
    expect(u.stages[0]!.key).toBe("do");
    await api.addCubeSetting(0, { usage: id, stage: "all" });
    expect(cube(0).settings).toEqual([{ usage: id, stage: "all" }]);
  });

  it("검토한 단계의 쓰기 권한을 저장한다", async () => {
    const d = draft("권한", "dev");
    d.stages[0]!.access = "write";
    const id = await api.reviewAndSave(d);
    const u = store.get().usages.find((x) => x.id === id)!;
    expect(u.stages[0]!.access).toBe("write");
  });

  it("draftUsage는 작은 작업이면 quick 초안을 돌려준다", async () => {
    store.change((s) => {
      s.account.state = "off";
    });
    expect((await api.draftUsage("아무 글", "small")).frame).toBe("quick");
  });

  it("draftUsage는 용도 글에 맞는 견본의 태도를 돌려준다", async () => {
    store.change((s) => {
      s.account.state = "off";
    });
    expect((await api.draftUsage("파이썬으로 통계 내기", "big")).priorities).toEqual([
      "다시 돌려도 같게",
      "가정 밝히기",
      "작은 단위로",
    ]);
  });

  it("초안의 태도 · 할 일 · 스킬을 싣고, 맡는 AI는 core가 채운다", async () => {
    const d = draft("웹 앱 개발");
    createSkills({
      library: defaultLibrary,
      store,
      dataDir: dir,
      home: dir,
      fetchText: async () => {
        throw new Error("이 시험은 설치하지 않아요");
      },
    }).refresh();
    d.stages[2]!.skills = ["anthropics-skills-frontend-design"];
    await api.reviewAndSave(d);
    const u = store.get().usages[0]!;
    expect(u.priorities).toEqual(["꼼꼼함"]);
    expect(u.stages[2]).toMatchObject({
      key: "implement",
      provider: "codex",
      tasks: ["구현 할 일"],
      skills: ["anthropics-skills-frontend-design"],
    });
  });

  it("이름은 20자에서 자르고 새 id는 지금 용도와 겹치지 않는다", async () => {
    expect(NAME_MAX).toBe(20);
    const a = await api.reviewAndSave(draft("a".repeat(50)));
    expect(store.get().usages[0]!.name).toHaveLength(20);
    await api.deleteUsage(a);
    const b = await api.reviewAndSave(draft("b"));
    const c = await api.reviewAndSave(draft("c"));
    expect(new Set([b, c]).size).toBe(2);
  });

  it("지운 프리셋의 id는 새 프리셋에 다시 주지 않아 옛 초안 저장은 거절된다", async () => {
    const a = await api.reviewAndSave(draft("A"));
    await api.deleteUsage(a);
    const b = await api.reviewAndSave(draft("B"));
    expect(b).not.toBe(a);
    await expect(api.reviewAndSave(draft("A 고침"), a)).rejects.toThrow("없는 프리셋이에요");
    expect(store.get().usages.map((u) => [u.id, u.name])).toEqual([[b, "B"]]);
  });

  it("되살리거나 견본으로 넣은 프리셋의 id도 지운 뒤 다시 주지 않는다", async () => {
    seedUsages(store); // u1 … u5
    await api.deleteUsage("u5");
    expect(await api.reviewAndSave(draft("새"))).toBe("u6");
  });

  it("큐브에 담으면 이전 범위를 교체하고 잘못된 요청은 배정을 보존한다", async () => {
    const id = await api.reviewAndSave(draft("웹 앱 개발"));
    await api.addCubeSetting(0, { usage: id, stage: "all" });
    await api.addCubeSetting(0, { usage: id, stage: "plan" });
    await api.addCubeSetting(0, { usage: id, stage: "plan" });
    await expect(api.addCubeSetting(0, { usage: id, stage: "nope" })).rejects.toThrow("없는 용도나 단계");
    await expect(api.addCubeSetting(0, { usage: "zz", stage: "all" })).rejects.toThrow("없는 용도나 단계");
    expect(cube(0)).toMatchObject({ settings: [{ usage: id, stage: "plan" }], current: 0 });
  });

  it("프리셋을 교체하면 고른 범위 하나만 남고 모드·창과 다른 큐브는 유지된다", async () => {
    const a = await api.reviewAndSave(draft("A"));
    const b = await api.reviewAndSave(draft("B"));
    await api.addCubeSetting(0, { usage: a, stage: "plan" });
    await api.addCubeSetting(1, { usage: a, stage: "all" });
    store.change((s) => {
      s.cubes[0]!.window = "w1";
    });
    await api.selectCubePreset(0, a);
    expect(cube(0).settings).toEqual([{ usage: a, stage: "plan" }]);
    await api.selectCubePreset(0, b);
    expect(cube(0).settings).toEqual([{ usage: b, stage: "all" }]);
    await api.selectCubePreset(0, a, "design");
    await expect(api.selectCubePreset(0, a, "missing")).rejects.toThrow("단계");
    await expect(api.selectCubePreset(0, "missing")).rejects.toThrow("없는 프리셋");
    expect(cube(0)).toMatchObject({
      settings: [{ usage: a, stage: "design" }],
      current: 0,
      mode: "window",
      window: "w1",
    });
    expect(cube(1).settings).toEqual([{ usage: a, stage: "all" }]);
    expect(store.get().usages.map((u) => u.id)).toEqual([a, b]);
  });

  it("용도를 지우면 큐브 전환 목록에서도 빠지고 current가 범위 안에 남는다", async () => {
    const idA = await api.reviewAndSave(draft("A"));
    const idB = await api.reviewAndSave(draft("B"));
    legacySettings(
      [
        { usage: idA, stage: "all" },
        { usage: idB, stage: "all" },
      ],
      1,
    );
    await api.deleteUsage(idB);
    expect(cube(0).settings).toEqual([{ usage: idA, stage: "all" }]);
    expect(cube(0).current).toBe(0);
    await api.deleteUsage("없는 id");
    expect(store.get().usages).toHaveLength(1);
  });

  it("프리셋 a를 지워도 지금 줄은 같은 줄(b)을 따라간다", async () => {
    const [a, b, c] = [
      await api.reviewAndSave(draft("a")),
      await api.reviewAndSave(draft("b")),
      await api.reviewAndSave(draft("c")),
    ];
    legacySettings(
      [a, b, c].map((usage) => ({ usage, stage: "all" })),
      1,
    );
    await api.deleteUsage(a);
    expect(cube(0).settings.map((x) => x.usage)).toEqual([b, c]);
    expect(cube(0).settings[cube(0).current]!.usage).toBe(b);
  });

  it.each([
    [["a", "b", "c"], 1, "a", ["b", "c"], 0],
    [["a", "b", "c"], 1, "b", ["a", "c"], 1],
    [["a", "b"], 1, "b", ["a"], 0],
    [["a"], 0, "a", [], 0],
  ])("빼면 current가 맞춰진다 %j", async (list, cur, del, left, next) => {
    const ids: Record<string, string> = {};
    for (const n of list) ids[n] = await api.reviewAndSave(draft(n));
    legacySettings(
      list.map((n) => ({ usage: ids[n]!, stage: "all" })),
      cur,
    );
    await api.removeCubeSetting(0, ids[del]!);
    expect(cube(0).settings.map((x) => x.usage)).toEqual(left.map((n) => ids[n]));
    expect(cube(0).current).toBe(next);
    expect(store.get().usages).toHaveLength(list.length); // 프리셋은 남는다
  });

  it("한 프리셋이 범위만 달리해 두 줄 있으면 둘 다 빠진다", async () => {
    const a = await api.reviewAndSave(draft("a"));
    const b = await api.reviewAndSave(draft("b"));
    legacySettings([
      { usage: a, stage: "all" },
      { usage: a, stage: "plan" },
      { usage: b, stage: "all" },
    ]);
    await api.removeCubeSetting(0, a);
    expect(cube(0).settings).toEqual([{ usage: b, stage: "all" }]);
  });

  it("고르는 중에 보관하면 목록에서도 빠지고, 하나 남으면 고르기가 닫힌다", async () => {
    const a = await api.reviewAndSave(draft("a"));
    const b = await api.reviewAndSave(draft("b"));
    const c = await api.reviewAndSave(draft("c"));
    for (const id of [a, b, c]) await api.setPresetInRotation(id, true);
    await api.selectCubePreset(0, b);
    store.change((s) => {
      s.picker = {
        slot: 0,
        kind: "usage",
        items: [a, b, c].map((id) => ({ id: `${id}|all`, title: id, sub: "전체 과정" })),
        index: 1,
        level: 1,
        until: Date.now() + 1000,
      };
    });
    await api.setPresetInRotation(a, false);
    expect(store.get().picker!.items.map((i) => i.id)).toEqual([`${b}|all`, `${c}|all`]);
    expect(store.get().picker!.index).toBe(0); // 강조는 b 그대로
    await api.setPresetInRotation(c, false);
    expect(store.get().picker).toBeNull();
  });

  it("확정한 작업 설정은 다시 켜도 남고 설정 변경 뒤에는 새 검토가 필요하다", async () => {
    attachPersist(store, dir);
    const settings = {
      model: "chosen",
      effort: "high",
      workDir: "/workspace",
      stageMinutes: 5,
      autoSkills: false,
      webSearch: false,
    };
    const d = { ...draft("설정 보존"), runSettings: settings };
    const reviewed = await api.reviewUsage(d);
    await expect(
      api.saveUsage({ ...d, runSettings: { ...settings, model: "other" } }, undefined, reviewed.token),
    ).rejects.toThrow(/검토/);
    const id = await api.saveUsage(d, undefined, reviewed.token);
    const restored = createStore();
    attachPersist(restored, dir);
    expect(restored.get().usages.find((u) => u.id === id)?.runSettings).toEqual(settings);
  });

  it("새 프리셋은 확정 즉시 다이얼 후보가 되고 보관한 뒤 다시 편집하면 보관함에 남는다", async () => {
    const d = draft("새 후보");
    const id = await api.reviewAndSave(d);
    expect(usageItems(store.get(), cube(0)).map((x) => x.id)).toContain(`${id}|all`);
    expect(cube(0).settings).toEqual([]);
    await api.setPresetInRotation(id, false);
    await api.reviewAndSave({ ...d, name: "수정한 후보" }, id);
    expect(usageItems(store.get(), cube(0)).map((x) => x.id)).not.toContain(`${id}|all`);
  });

  it("중간에 놓은 프리셋은 편집하고 재시작해도 다이얼 순서와 큐브 배정을 유지한다", async () => {
    attachPersist(store, dir);
    const a = await api.reviewAndSave(draft("첫째"));
    const b = await api.reviewAndSave(draft("둘째"));
    const c = await api.reviewAndSave(draft("셋째"));
    await api.selectCubePreset(0, c);
    await api.setPresetInRotation(b, true, null);
    await api.setPresetInRotation(a, true, c);
    await api.reviewAndSave(draft("고친 첫째"), a);
    const restored = createStore();
    attachPersist(restored, dir);
    const s = restored.get();
    expect(usageItems(s, s.cubes[0]!).map((item) => item.id)).toEqual([a, c, b].map((id) => id + "|all"));
    expect(s.cubes[0]!.settings).toEqual([{ usage: c, stage: "all" }]);
  });

  it("큐브에서 해제한 전환 후보는 다시 시작해도 보관함으로 가지 않는다", async () => {
    attachPersist(store, dir);
    const id = await api.reviewAndSave(draft("공유 후보"));
    await api.selectCubePreset(0, id);
    await api.removeCubeSetting(0, id);
    const restored = createStore();
    attachPersist(restored, dir);
    expect(restored.get().usages.find((u) => u.id === id)?.inRotation).toBe(true);
    expect(restored.get().cubes.flatMap((c) => c.settings)).not.toContainEqual({ usage: id, stage: "all" });
  });

  it("setPrefs가 값을 바꾸고 새 store로 다시 읽어도 남는다", async () => {
    attachPersist(store, dir);
    await api.setPrefs({ padLed: 40 });
    expect(store.get().settings.prefs.padLed).toBe(40);
    const store2 = createStore();
    attachPersist(store2, dir);
    expect(store2.get().settings.prefs).toEqual({ ...DEFAULT_PREFS, padLed: 40 });
  });

  it("같은 프리셋을 다른 틀로 고치면 사라진 과정을 가리키던 큐브 줄이 빠진다", async () => {
    const id = await api.reviewAndSave(draft("X"));
    legacySettings(
      [
        { usage: id, stage: "design" },
        { usage: id, stage: "all" },
      ],
      1,
    );
    expect(await api.reviewAndSave(draft("X", "lecture"), id)).toBe(id);
    expect(cube(0).settings).toEqual([{ usage: id, stage: "all" }]);
    expect(cube(0).current).toBe(0);
  });
});

describe("모르는 틀 · 틀과 다른 과정", () => {
  it("모르는 틀 프리셋은 담거나 시킬 수 없다", async () => {
    const r = await rig();
    await expect(presetTestApi(r.store).reviewAndSave({ ...draft("새 틀"), frame: "gone" })).rejects.toThrow(/틀/);
    r.store.change((s) => {
      s.usages.push({ ...structuredClone(s.usages[0]!), id: "u9", frame: "gone" });
      const a = s.cubes[0]!;
      a.mode = "ai";
      a.settings = [{ usage: "u9", stage: "all" }];
      a.current = 0;
    });
    await expect(r.api.addCubeSetting(1, { usage: "u9", stage: "all" })).rejects.toThrow("틀을 찾을 수 없어요");
    await expect(r.api.startAi(0, "일")).rejects.toThrow("틀을 찾을 수 없어요");
    expect(r.cube(A).ai).toBeUndefined();
    expect(r.cube(B).settings.map((x) => x.usage)).not.toContain("u9");
  });
});

describe("저장 파일", () => {
  it("저장 파일은 2판이고 큐브 등록 · rules · prefs를 싣는다", async () => {
    attachPersist(store, dir);
    addCubeA();
    await api.setRules({ lift: "close" });
    const file = readFile();
    expect(file.v).toBe(2);
    expect(file.cubes[0]).toMatchObject({ slot: 0, name: "A", mac4: "A2:F0", mode: "window" });
    // 연결 · 자리 · 배터리는 패드가 다시 알려 주므로 싣지 않는다. 맡은 창은 번호와 앱 이름만
    expect(Object.keys(file.cubes[0]!).sort()).toEqual([
      "app",
      "current",
      "effort",
      "icon",
      "mac4",
      "mode",
      "name",
      "onPad",
      "settings",
      "slot",
      "window",
    ]);
    expect(file.rules.lift).toBe("close");
    expect(file.prefs).toEqual(DEFAULT_PREFS);
  });

  it("다시 켜면 등록한 큐브와 설정이 되살아난다", async () => {
    attachPersist(store, dir);
    addCubeA();
    await api.setRules({ lift: "close" });

    const store2 = createStore();
    expect(attachPersist(store2, dir)).toBe(true);
    expect(store2.get().cubes.map((c) => [c.name, c.link, c.xy])).toEqual([["A", "down", null]]);
    expect(store2.get().cubes[0]).toMatchObject({
      slot: 0,
      mac4: "A2:F0",
      mode: "window",
      downReason: "link",
      battPct: null,
      window: null,
      state: "recog", // 끌 때 패드 위였다: 다시 식별돼도 놓은 것으로 보지 않는다
      docked: false,
      charging: false,
    });
    expect(store2.get().settings.rules.lift).toBe("close");
  });

  it("설정 값(prefs)을 바꾸면 저장되고 다시 켜도 남는다", () => {
    attachPersist(store, dir);
    store.change((s) => (s.settings.prefs.padLed = 40));
    const store2 = createStore();
    attachPersist(store2, dir);
    expect(store2.get().settings.prefs.padLed).toBe(40);
    expect(store2.get().settings.prefs.cubeLed).toBe(38);
  });

  it("스킬은 내 PC에서 불러온 것만 싣고 사용 안 함 설정도 다시 켜면 되살린다", async () => {
    const skill = (id: string, source: Skill["source"]): Skill => ({
      id,
      name: id,
      desc: "",
      source,
      url: source === "list" ? `https://github.com/anthropics/skills/tree/abc/${id}` : null,
      installed: true,
      access: "read",
      license: null,
      version: 0,
    });
    attachPersist(store, dir);
    store.change((s) => (s.skills = [skill("frontend-design", "list"), skill("my-notes", "pc")]));
    await api.setSkillBlocked("my-notes", true);
    expect(readFile().skills.map((k) => k.id)).toEqual(["my-notes"]);
    const store2 = createStore();
    attachPersist(store2, dir);
    expect(store2.get().skills).toEqual([skill("my-notes", "pc")]);
    const restored = presetTestApi(store2);
    expect(store2.get().settings.prefs.blockedSkills).toEqual(["my-notes"]);
    await expect(restored.installSkill("my-notes")).rejects.toThrow("사용 안 함");
    await restored.setSkillBlocked("my-notes", false);
    expect(store2.get().settings.prefs.blockedSkills).toEqual([]);
  });

  it.each([
    ["1판 파일", '{"v":1,"usages":[],"cubes":[]}'],
    ["깨진 파일", "{"],
  ])("%s은 .bad로 옮기고 빈 상태로 시작한다", (_, text) => {
    writeFileSync(join(dir, DATA_FILE), text);
    let found = true;
    expect(() => (found = attachPersist(store, dir))).not.toThrow();
    expect(found).toBe(false);
    expect(existsSync(join(dir, "cubespace.json.bad"))).toBe(true);
    expect(readFileSync(join(dir, "cubespace.json.bad"), "utf8")).toBe(text);
    expect(store.get().usages).toEqual([]);
    expect(store.get().cubes).toEqual([]);
    // 그 뒤의 변경은 새 2판 파일에 쓴다
    addCubeA();
    expect(readFile().v).toBe(2);
  });

  it("2판이 아니거나 칸의 모양이 다르면 못 읽은 것으로 본다", () => {
    const ok = {
      v: 2,
      usages: [],
      rules: emptySnapshot().settings.rules,
      prefs: DEFAULT_PREFS,
      skills: [],
      cubes: [{ slot: 0, name: "A", mac4: "A2:F0", mode: "window", settings: [], current: 0 }],
    };
    writeFileSync(join(dir, DATA_FILE), JSON.stringify(ok));
    // 맡은 창 · 아이콘 칸이 없는 옛 2판 파일도 읽는다(묶임 없음, 기본 아이콘)
    expect(loadData(dir)).toEqual({
      ...ok,
      cubes: [{ ...ok.cubes[0], window: null, app: null, icon: "heart", onPad: false }],
    });
    for (const bad of [
      { ...ok, v: 3 },
      { ...ok, usages: {} },
      { ...ok, rules: undefined },
      { ...ok, prefs: null },
      { ...ok, skills: {} },
      { ...ok, cubes: 1 },
      { ...ok, cubes: [{ mac4: "A2:F0", settings: [], current: 0 }] }, // 1판의 큐브 모양
      { ...ok, cubes: [{ ...ok.cubes[0], slot: 6 }] },
      { ...ok, cubes: [{ ...ok.cubes[0], mode: "x" }] },
    ]) {
      writeFileSync(join(dir, DATA_FILE), JSON.stringify(bad));
      expect(loadData(dir)).toBeNull();
      expect(existsSync(join(dir, DATA_FILE + ".bad"))).toBe(true);
    }
  });

  describe("옛 저장 파일의 프리셋은 틀에 맞춰 되살린다", () => {
    const write = (mutate: (usages: Persisted["usages"]) => void) => {
      attachPersist(store, dir);
      return Promise.all([api.reviewAndSave(draft("틀", "dev")), api.reviewAndSave(draft("간단", "quick"))]).then(
        () => {
          const f = readFile();
          for (const u of f.usages) delete u.customStages;
          mutate(f.usages);
          writeFileSync(join(dir, DATA_FILE), JSON.stringify(f));
          return loadData(dir)!;
        },
      );
    };
    it("quick 프리셋을 되살린다", async () => {
      const d = await write(() => {});
      expect(d.usages.map((u) => u.frame)).toEqual(["dev", "quick"]);
    });
    it("plan 과정의 access가 write이거나 없어도 틀을 맞추면 read다", async () => {
      await write((us) => {
        us[0]!.stages[0]!.access = "write";
        delete (us[0]!.stages[1] as Partial<Persisted["usages"][0]["stages"][0]>).access;
      });
      const store2 = createStore();
      attachPersist(store2, dir);
      store2.change((s) => applyFrames(s, DEFAULT_FRAMES));
      expect(store2.get().usages[0]!.stages.map((x) => x.access)).toEqual(["read", "read", "write", "read"]);
    });
    it("옛 파일의 과정 본문(md · sha256)은 버린다", async () => {
      const d = await write((us) => Object.assign(us[0]!.stages[0]!, { md: "옛 본문", sha256: "0".repeat(64) }));
      expect(Object.keys(d.usages[0]!.stages[0]!).sort()).toEqual([
        "access",
        "key",
        "provider",
        "skills",
        "tasks",
        "title",
      ]);
    });
    it("flags가 없는 저장 프리셋도 켤 때 죽지 않고 flags는 []다", async () => {
      await write((us) => delete (us[0] as Partial<Persisted["usages"][0]>).flags);
      const store2 = createStore();
      attachPersist(store2, dir);
      createLibrary({ store: store2, url: null, log: () => {} }); // core index.ts처럼 라이브러리를 얹는다
      expect(store2.get().usages.map((u) => u.flags)).toEqual([[], []]);
    });
    it("저장 파일의 모르는 틀 프리셋은 지우지 않는다", async () => {
      await write((us) => (us[0]!.frame = "gone"));
      const store2 = createStore();
      attachPersist(store2, dir);
      store2.change((s) => applyFrames(s, DEFAULT_FRAMES));
      expect(store2.get().usages.map((u) => u.frame)).toEqual(["gone", "quick"]);
    });
    it("과정이 틀과 다른 저장 프리셋은 남기되 담거나 시킬 수 없다", async () => {
      await write((us) => (us[0]!.stages = us[0]!.stages.filter((x) => x.key !== "design")));
      const r = await rig();
      attachPersist(r.store, dir);
      r.store.change((s) => applyFrames(s, DEFAULT_FRAMES));
      const u = r.store.get().usages[0]!;
      expect(u.stages.map((x) => x.key)).toEqual(["plan", "implement", "review"]);
      r.store.change((s) => {
        s.settings.prefs.workDir = "/work"; // 읽은 파일의 설정이 작업 폴더를 비웠다
        const a = s.cubes[0]!;
        a.mode = "ai";
        a.settings = [{ usage: u.id, stage: "implement" }];
        a.current = 0;
      });
      await expect(r.api.startAi(0, "일")).rejects.toThrow("프리셋의 과정이 틀과 달라요");
      await expect(r.api.addCubeSetting(1, { usage: u.id, stage: "implement" })).rejects.toThrow(
        "프리셋의 과정이 틀과 달라요",
      );
      expect(r.cube(A).ai).toBeUndefined();
    });
  });

  describe("안쪽 값이 틀린 2판 파일은 틀린 것만 버리고 나머지를 되살린다", () => {
    const mine: Skill = {
      id: "pc-my-notes",
      name: "my-notes",
      desc: "",
      source: "pc",
      url: null,
      installed: true,
      access: "write",
      license: null,
      version: 0,
    };
    // 큐브 A에 [좋은/all, 나쁜/all], 내 PC 스킬 하나, lift: close를 저장한 파일을 bad로 망가뜨린다
    type Raw = Persisted & Record<string, unknown>;
    it.each<[string, (f: Raw, bad: string) => void, (s: Snapshot, good: string) => void]>([
      ["skills: [null]", (f) => (f.skills as unknown[]).unshift(null), (s) => expect(s.skills).toEqual([mine])],
      [
        "features가 글자인 스킬",
        (f) => (f.skills as unknown[]).unshift({ ...mine, id: "pc-bad", features: "x" }),
        (s) => expect(s.skills).toEqual([mine]),
      ],
      [
        "features · strengths · limitations가 글자 배열이거나 없는 스킬",
        (f) =>
          (f.skills as unknown[]).unshift({
            ...mine,
            id: "pc-ok",
            features: ["a다."],
            strengths: [],
            limitations: ["b다."],
          }),
        (s) =>
          expect(s.skills).toEqual([
            { ...mine, id: "pc-ok", features: ["a다."], strengths: [], limitations: ["b다."] },
            mine,
          ]),
      ],
      [
        "rules.skipApps: null(모르는 칸은 버린다)",
        (f) => Object.assign(f.rules, { skipApps: null, backSec: 3 }),
        (s) => expect(s.settings.rules).toEqual({ ...emptySnapshot().settings.rules, lift: "close" }),
      ],
      [
        "tasks가 없는 과정",
        (f, bad) =>
          delete (f.usages.find((u) => u.id === bad)!.stages[0] as Partial<Snapshot["usages"][0]["stages"][0]>).tasks,
        (s, good) => {
          expect(s.usages.map((u) => u.name)).toEqual(["좋은"]);
          expect(s.cubes[0]!.settings).toEqual([{ usage: good, stage: "all" }]);
        },
      ],
      [
        "한 슬롯 · 한 mac4에 큐브 둘",
        (f) =>
          f.cubes.push(
            { slot: 0, name: "B", mac4: "A2:F1", mode: "ai", settings: [], current: 0 },
            { slot: 1, name: "B", mac4: "A2:F0", mode: "ai", settings: [], current: 0 },
          ),
        (s) => expect(s.cubes.map((c) => [c.slot, c.mac4, c.mode])).toEqual([[0, "A2:F0", "window"]]),
      ],
      [
        "usage가 글자가 아닌 줄",
        (f) => {
          f.cubes[0]!.settings.unshift(null as never, { usage: 1, stage: "all" } as never);
          f.cubes[0]!.current = 2;
        },
        (s, good) => {
          expect(s.cubes[0]!.settings[0]).toEqual({ usage: good, stage: "all" });
          expect(s.cubes[0]!.current).toBe(0);
        },
      ],
    ])("%s", async (_, spoil, check) => {
      attachPersist(store, dir);
      addCubeA();
      const good = await api.reviewAndSave(draft("좋은"));
      const bad = await api.reviewAndSave(draft("나쁜"));
      legacySettings([
        { usage: good, stage: "all" },
        { usage: bad, stage: "all" },
      ]);
      await api.setRules({ lift: "close" });
      store.change((s) => (s.skills = [mine]));
      const f = readFile() as Raw;
      spoil(f, bad);
      writeFileSync(join(dir, DATA_FILE), JSON.stringify(f));

      const { store: store2, pad } = setup();
      expect(attachPersist(store2, dir)).toBe(true);
      const s = store2.get();
      check(s, good);
      expect(s.usages.map((u) => u.id)).toContain(good);
      expect(s.cubes[0]).toMatchObject({ slot: 0, mac4: "A2:F0", name: "A" });
      expect(s.settings.rules.lift).toBe("close");

      // 다음 패드 메시지(돌리기)에서도 던지지 않는다
      store2.change((x) => x.windows.push({ id: "w1", app: "notepad", title: "메모", owner: null, status: "linked" }));
      const p = fakeConn();
      pad.attach(p.conn);
      p.emit("sync", { cubes: [{ id: "A2:F0", xy: [40, 60], link: "up", battPct: 80 }] });
      p.emit("dial", { id: "A2:F0", level: 1 });
      expect(store2.get().picker!.items.map((i) => i.id)).toEqual(["w1", "none"]);
    });
  });

  it("저장 파일에서 다시 불러온다. 창 제목은 파일에 없고 맡은 창은 번호 · 앱 이름만 있다", async () => {
    attachPersist(store, dir);
    addCubeA();
    store.change((s) => {
      s.windows.push({ id: "w1", app: "notepad", title: "비밀 문서 - 메모장", owner: "A", status: "linked" });
      s.cubes[0]!.window = "w1";
    });
    const id = await api.reviewAndSave(draft("웹 앱 개발"));
    await api.addCubeSetting(0, { usage: id, stage: "plan" });
    const text = readFileSync(join(dir, DATA_FILE), "utf8");
    expect(text).not.toContain("비밀 문서");
    expect(text).not.toContain("windows");
    expect(readFile().cubes[0]).toMatchObject({ window: "w1", app: "notepad" });

    const store2 = createStore();
    attachPersist(store2, dir);
    expect(store2.get().usages).toHaveLength(1);
    expect(store2.get().cubes[0]!.settings).toEqual([{ usage: id, stage: "plan" }]);
    // 창 프로그램이 붙어 같은 창인지 볼 때까지 그 창은 목록 · 고르기에 나오지 않는 "gone"으로 둔다
    expect(store2.get().cubes[0]!).toMatchObject({ window: "w1", state: "recog" }); // 패드 위였다
    expect(store2.get().windows).toEqual([{ id: "w1", app: "notepad", title: "", owner: "A", status: "gone" }]);
  });

  it("바뀌지 않으면 다시 쓰지 않는다", async () => {
    attachPersist(store, dir);
    addCubeA();
    await api.reviewAndSave(draft("A"));
    const file = join(dir, DATA_FILE);
    writeFileSync(file, readFileSync(file, "utf8") + " "); // 표식
    store.change((s) => {
      s.cubes[0]!.battPct = 50;
      s.cubes[0]!.xy = [60, 70];
    });
    expect(readFileSync(file, "utf8").endsWith(" ")).toBe(true);
  });

  it("다시 켜면 재등록 없이 바로 되살아나고 같은 슬롯에 큐브가 둘 생기지 않는다", async () => {
    attachPersist(store, dir);
    addCubeA();
    const id = await api.reviewAndSave(draft("웹 앱 개발"));
    legacySettings(
      [
        { usage: id, stage: "all" },
        { usage: id, stage: "plan" },
      ],
      1,
    );

    // 패드와 장치 추가까지 잇는 새 core로 다시 켠다
    const { store: store2, api: api2, pad } = setup();
    attachPersist(store2, dir);
    expect(store2.get().cubes.map((c) => [c.slot, c.mac4])).toEqual([[0, "A2:F0"]]);
    expect(store2.get().cubes[0]!.settings).toEqual([{ usage: id, stage: "plan" }]);
    expect(readFile().cubes[0]).toMatchObject({ settings: [{ usage: id, stage: "plan" }], current: 0 });
    expect(store2.get().cubes[0]!.current).toBe(0);

    // 패드가 붙으면 자리 · 연결만 옮겨지고, 확인점에 올려도 다시 등록되지 않는다
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", {
      cubes: [
        { id: "A2:F0", xy: [40, 60], link: "up", battPct: 80 },
        { id: "A2:F1", xy: null, link: "up", battPct: 80 },
      ],
    });
    expect(store2.get().cubes[0]).toMatchObject({ link: "up", xy: [40, 60], current: 0 });
    expect(await api2.startPairing()).toBe(1);
    p.emit("cube", { id: "A2:F0", xy: PAD_CHECK.xy });
    expect(store2.get().cubes).toHaveLength(1);
    p.emit("cube", { id: "A2:F1", xy: PAD_CHECK.xy });
    expect(store2.get().cubes.map((c) => [c.slot, c.mac4])).toEqual([
      [0, "A2:F0"],
      [1, "A2:F1"],
    ]);
  });

  it("같은 mac4의 큐브가 이미 있으면 그 큐브에 모드 · 전환 목록 · current만 얹는다", async () => {
    attachPersist(store, dir);
    addCubeA();
    const id = await api.reviewAndSave(draft("웹 앱 개발"));
    await api.addCubeSetting(0, { usage: id, stage: "all" });
    store.change((s) => (s.cubes[0]!.mode = "ai"));

    const store2 = createStore();
    seedDev(store2);
    attachPersist(store2, dir);
    expect(store2.get().cubes).toHaveLength(6);
    expect(store2.get().cubes[0]).toMatchObject({
      mac4: "A2:F0",
      mode: "ai",
      settings: [{ usage: id, stage: "all" }],
      current: 0,
    });
  });

  describe("되살아난 큐브의 전환 목록은 프리셋이 바뀌면 같이 정리된다", () => {
    // 큐브 A2:F0에 [{id, design}, {id, all}] (current 1)을 담아 저장한 뒤 새 store로 다시 켠다
    async function restart() {
      attachPersist(store, dir);
      addCubeA();
      const id = await api.reviewAndSave(draft("X"));
      legacySettings(
        [
          { usage: id, stage: "design" },
          { usage: id, stage: "all" },
        ],
        1,
      );
      const store2 = createStore();
      attachPersist(store2, dir);
      return { id, store2, api2: presetTestApi(store2) };
    }

    it("프리셋을 지우면 그 줄이 빠지고 파일에도 없다", async () => {
      const { id, store2, api2 } = await restart();
      await api2.deleteUsage(id);
      expect(store2.get().cubes[0]!.settings).toEqual([]);
      expect(store2.get().cubes[0]!.current).toBe(0);
      expect(JSON.stringify(loadData(dir)!.cubes)).not.toContain(`"${id}"`);
    });

    it("다른 틀로 덮어쓰면 사라진 과정의 줄만 빠지고 current가 범위 안에 남는다", async () => {
      const { id, store2, api2 } = await restart();
      await api2.reviewAndSave(draft("X", "lecture"), id);
      expect(store2.get().cubes[0]!.settings).toEqual([{ usage: id, stage: "all" }]);
      expect(store2.get().cubes[0]!.current).toBe(0);
      const onDisk = loadData(dir)!.cubes.find((c) => c.mac4 === "A2:F0")!;
      expect(onDisk.settings).toEqual([{ usage: id, stage: "all" }]);
      expect(onDisk.current).toBe(0);
    });
  });

  it("등록을 해제한 큐브는 전환 목록과 함께 파일에서도 지운다", async () => {
    attachPersist(store, dir);
    addCubeA();
    const id = await api.reviewAndSave(draft("A"));
    await api.addCubeSetting(0, { usage: id, stage: "all" });
    await api.unregisterCube(0);
    expect(loadData(dir)!.cubes).toEqual([]);
  });
});

describe("개발 견본", () => {
  it("개발 견본은 프리셋 다섯과 전환 목록을 넣는다", () => {
    seedDev(store);
    seedUsages(store);
    const s = store.get();
    expect(s.usages.map((u) => u.name)).toEqual([
      "웹 앱 개발",
      "강의 슬라이드",
      "버그 고치기",
      "발표 자료",
      "API 서버",
    ]);
    expect(s.usages.map((u) => [u.id, u.frame])).toEqual([
      ["u1", "dev"],
      ["u2", "lecture"],
      ["u3", "dev"],
      ["u4", "lecture"],
      ["u5", "dev"],
    ]);
    expect(s.usages.map((u) => u.purpose)).toEqual([
      "React와 TypeScript로 만드는 웹 앱 개발",
      "대학 강의에 쓸 슬라이드 자료 만들기",
      "이미 있는 코드의 버그를 찾아 고치기",
      "팀 발표에 쓸 슬라이드 만들기",
      "Node로 만드는 API 서버 개발",
    ]);
    // 태도 · 할 일 · 스킬은 견본 그대로(버그 고치기 · API 서버는 웹 앱 개발, 발표 자료는 강의 슬라이드)
    expect(s.usages[2]!.priorities).toEqual(PRESET_SAMPLES[0]!.priorities);
    expect(s.usages[3]!.stages.map((x) => x.tasks)).toEqual(PRESET_SAMPLES[1]!.stages.map((x) => x.tasks));
    expect(s.usages[4]!.stages[2]!.skills).toEqual(["anthropics-skills-frontend-design"]);
    expect(s.usages[1]!.stages[2]).toMatchObject({ key: "write", title: "작성", access: "write", provider: "codex" });
    expect(s.usages.every((u) => u.flags.length === 0)).toBe(true);

    expect(cube(1).settings).toEqual([{ usage: "u1", stage: "plan" }]);
    expect(cube(5).settings).toEqual([{ usage: "u1", stage: "all" }]);
    expect(cube(3).settings).toEqual([{ usage: "u2", stage: "all" }]);
    expect(cube(0).settings).toEqual([{ usage: "u3", stage: "implement" }]);
    expect(cube(4).settings).toEqual([{ usage: "u5", stage: "all" }]);
    expect(cube(2).settings).toEqual([]); // u4 발표 자료는 어디에도 담지 않는다
  });

  it("저장된 프리셋이 있으면 견본 프리셋도 전환 목록도 넣지 않는다", async () => {
    seedDev(store);
    await api.reviewAndSave(draft("A"));
    seedUsages(store);
    expect(store.get().usages.map((u) => u.name)).toEqual(["A"]);
    expect(store.get().cubes.every((c) => c.settings.length === 0)).toBe(true);
  });

  it("저장 파일에 1개 있으면 attachPersist 뒤 seedUsages를 불러도 1개", async () => {
    attachPersist(store, dir);
    await api.reviewAndSave(draft("A"));
    const store2 = createStore();
    seedDev(store2);
    attachPersist(store2, dir);
    seedUsages(store2);
    expect((store2.get() as Snapshot).usages).toHaveLength(1);
  });

  it("처음 켜면 견본을 넣고 저장한다. 견본 큐브 하나를 등록 해제하고 다시 켜면 다섯 그대로다", async () => {
    const first = boot();
    expect(first.st.get().cubes).toHaveLength(6);
    expect(loadData(dir)!.usages).toHaveLength(5);
    await first.api.unregisterCube(5);

    const again = boot();
    expect(again.st.get().cubes.map((c) => c.name)).toEqual(["A", "B", "C", "D", "E"]);
    expect(again.st.get().usages).toHaveLength(5);
    expect(again.st.get().cubes[1]!.settings).toEqual([{ usage: "u1", stage: "plan" }]);
  });

  it("프리셋을 모두 지우고 다시 켜면 빈 목록이다", async () => {
    const first = boot();
    for (const u of first.st.get().usages) await first.api.deleteUsage(u.id);

    const again = boot();
    expect(again.st.get().usages).toEqual([]);
    expect(again.st.get().cubes).toHaveLength(6);
    expect(again.st.get().cubes.every((c) => c.settings.length === 0)).toBe(true);
  });
});
