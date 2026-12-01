import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PREFS,
  FRAMES,
  NAME_MAX,
  PAD_CHECK,
  PRESET_SAMPLES,
  type Cube,
  type FrameId,
  type Skill,
  type Snapshot,
  type UsageDraft,
} from "@cubespace/protocol";
import { createApi, type Side } from "../src/api";
import { attachPersist, DATA_FILE, loadData, type Persisted } from "../src/persist";
import { seedDev, seedUsages } from "../src/seed";
import { createStore, emptySnapshot } from "../src/store";
import { fakeConn } from "./fakeConn";
import { setup } from "./rig";

const side: Side = { padCubes: () => [], tryPair() {}, command() {} };

function draft(name: string, frame: FrameId = "dev"): UsageDraft {
  return {
    name,
    purpose: "",
    frame,
    priorities: ["꼼꼼함"],
    flags: [],
    stages: FRAMES[frame].stages.map(([key, title, access]) => ({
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
let api: ReturnType<typeof createApi>;
const cube = (slot: number) => store.get().cubes[slot]!;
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
  return { st, api: createApi(st, side) };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-"));
  store = createStore();
  api = createApi(store, side);
});

describe("용도 API", () => {
  beforeEach(() => seedDev(store));

  it("저장하면 판 1, 같은 이름으로 다시 저장하면 id는 그대로이고 판 2", async () => {
    const id = await api.saveUsage(draft("웹 앱 개발"));
    expect(await api.saveUsage(draft("  웹 앱 개발 "))).toBe(id);
    const u = store.get().usages;
    expect(u).toHaveLength(1);
    expect(u[0]!.version).toBe(2);
    expect(u[0]!.stages[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("초안의 태도 · 할 일 · 스킬을 싣고, 맡는 AI와 md는 core가 채운다", async () => {
    const d = draft("웹 앱 개발");
    d.stages[2]!.skills = ["anthropics-skills-frontend-design"];
    await api.saveUsage(d);
    const u = store.get().usages[0]!;
    expect(u.priorities).toEqual(["꼼꼼함"]);
    expect(u.stages[2]).toMatchObject({
      key: "implement",
      provider: "codex",
      tasks: ["구현 할 일"],
      skills: ["anthropics-skills-frontend-design"],
    });
    expect(u.stages[2]!.md).toContain("## 할 일\n1. 구현 할 일");
  });

  it("이름은 20자에서 자르고 새 id는 지금 용도와 겹치지 않는다", async () => {
    expect(NAME_MAX).toBe(20);
    const a = await api.saveUsage(draft("a".repeat(50)));
    expect(store.get().usages[0]!.name).toHaveLength(20);
    await api.deleteUsage(a);
    const b = await api.saveUsage(draft("b"));
    const c = await api.saveUsage(draft("c"));
    expect(new Set([b, c]).size).toBe(2);
  });

  it("빈 이름 · 단계 없는 용도는 거절한다", async () => {
    await expect(api.saveUsage(draft("   "))).rejects.toThrow("묶음 이름");
    await expect(api.saveUsage({ ...draft("x"), stages: [] })).rejects.toThrow("단계가 없어요");
  });

  it("큐브에 담기는 끝에 덧붙이고, 같은 것은 두 번 담기지 않고, 없는 단계는 거절한다", async () => {
    const id = await api.saveUsage(draft("웹 앱 개발"));
    await api.addCubeSetting(0, { usage: id, stage: "all" });
    await api.addCubeSetting(0, { usage: id, stage: "plan" });
    await api.addCubeSetting(0, { usage: id, stage: "plan" });
    expect(cube(0).settings).toEqual([
      { usage: id, stage: "all" },
      { usage: id, stage: "plan" },
    ]);
    expect(cube(0).current).toBe(0);
    await expect(api.addCubeSetting(0, { usage: id, stage: "nope" })).rejects.toThrow("없는 용도나 단계");
    await expect(api.addCubeSetting(0, { usage: "zz", stage: "all" })).rejects.toThrow("없는 용도나 단계");
  });

  it("용도를 지우면 큐브 전환 목록에서도 빠지고 current가 범위 안에 남는다", async () => {
    const idA = await api.saveUsage(draft("A"));
    const idB = await api.saveUsage(draft("B"));
    await api.addCubeSetting(0, { usage: idA, stage: "all" });
    await api.addCubeSetting(0, { usage: idB, stage: "all" });
    store.change((s) => (s.cubes[0]!.current = 1));
    await api.deleteUsage(idB);
    expect(cube(0).settings).toEqual([{ usage: idA, stage: "all" }]);
    expect(cube(0).current).toBe(0);
    await api.deleteUsage("없는 id");
    expect(store.get().usages).toHaveLength(1);
  });

  it("같은 이름을 다른 틀로 덮어쓰면 사라진 단계를 가리키던 큐브 세팅이 빠진다", async () => {
    const id = await api.saveUsage(draft("X"));
    await api.addCubeSetting(0, { usage: id, stage: "design" });
    await api.addCubeSetting(0, { usage: id, stage: "all" });
    store.change((s) => (s.cubes[0]!.current = 1));
    expect(await api.saveUsage(draft("X", "lecture"))).toBe(id);
    expect(cube(0).settings).toEqual([{ usage: id, stage: "all" }]);
    expect(cube(0).current).toBe(0);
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
    // 연결 · 자리 · 배터리 · 맡은 창은 패드와 창 프로그램이 다시 알려 주므로 싣지 않는다
    expect(Object.keys(file.cubes[0]!).sort()).toEqual(["current", "mac4", "mode", "name", "settings", "slot"]);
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
      state: "idle",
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
    expect(store2.get().settings.prefs.cubeLed).toBe(80);
  });

  it("스킬은 내 PC에서 불러온 것만 싣고 다시 켜면 되살린다", () => {
    const skill = (id: string, source: Skill["source"]): Skill => ({
      id,
      name: id,
      desc: "",
      source,
      url: source === "list" ? `https://github.com/anthropics/skills/tree/abc/${id}` : null,
      installed: true,
      access: "read",
      license: null,
    });
    attachPersist(store, dir);
    store.change((s) => (s.skills = [skill("frontend-design", "list"), skill("my-notes", "pc")]));
    expect(readFile().skills.map((k) => k.id)).toEqual(["my-notes"]);
    const store2 = createStore();
    attachPersist(store2, dir);
    expect(store2.get().skills).toEqual([skill("my-notes", "pc")]);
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
    expect(loadData(dir)).toEqual(ok);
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

  it("저장 파일에서 다시 불러온다. 창 · 창 제목은 파일에 없다", async () => {
    attachPersist(store, dir);
    addCubeA();
    store.change((s) => {
      s.windows.push({ id: "w1", app: "notepad", title: "비밀 문서 - 메모장", owner: "A", status: "linked" });
      s.cubes[0]!.window = "w1";
    });
    const id = await api.saveUsage(draft("웹 앱 개발"));
    await api.addCubeSetting(0, { usage: id, stage: "plan" });
    const text = readFileSync(join(dir, DATA_FILE), "utf8");
    expect(text).not.toContain("비밀 문서");
    expect(text).not.toContain("windows");
    expect(text).not.toContain('"w1"');

    const store2 = createStore();
    attachPersist(store2, dir);
    expect(store2.get().usages).toHaveLength(1);
    expect(store2.get().cubes[0]!.settings).toEqual([{ usage: id, stage: "plan" }]);
    expect(store2.get().cubes[0]!.window).toBeNull();
    expect(store2.get().windows).toEqual([]);
  });

  it("바뀌지 않으면 다시 쓰지 않는다", async () => {
    attachPersist(store, dir);
    addCubeA();
    await api.saveUsage(draft("A"));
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
    const id = await api.saveUsage(draft("웹 앱 개발"));
    await api.addCubeSetting(0, { usage: id, stage: "all" });
    await api.addCubeSetting(0, { usage: id, stage: "plan" });
    store.change((s) => (s.cubes[0]!.current = 1));

    // 패드와 장치 추가까지 잇는 새 core로 다시 켠다
    const { store: store2, api: api2, pad } = setup();
    attachPersist(store2, dir);
    expect(store2.get().cubes.map((c) => [c.slot, c.mac4])).toEqual([[0, "A2:F0"]]);
    expect(store2.get().cubes[0]!.settings).toEqual([
      { usage: id, stage: "all" },
      { usage: id, stage: "plan" },
    ]);
    expect(store2.get().cubes[0]!.current).toBe(1);

    // 패드가 붙으면 자리 · 연결만 옮겨지고, 확인점에 올려도 다시 등록되지 않는다
    const p = fakeConn();
    pad.attach(p.conn);
    p.emit("sync", {
      cubes: [
        { id: "A2:F0", xy: [40, 60], link: "up", battPct: 80 },
        { id: "A2:F1", xy: null, link: "up", battPct: 80 },
      ],
    });
    expect(store2.get().cubes[0]).toMatchObject({ link: "up", xy: [40, 60], current: 1 });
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
    const id = await api.saveUsage(draft("웹 앱 개발"));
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
      const id = await api.saveUsage(draft("X"));
      await api.addCubeSetting(0, { usage: id, stage: "design" });
      await api.addCubeSetting(0, { usage: id, stage: "all" });
      store.change((s) => (s.cubes[0]!.current = 1));
      const store2 = createStore();
      attachPersist(store2, dir);
      return { id, store2, api2: createApi(store2, side) };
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
      await api2.saveUsage(draft("X", "lecture"));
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
    const id = await api.saveUsage(draft("A"));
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
    expect(s.usages[1]!.stages[2]!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(s.usages.every((u) => u.flags.length === 0)).toBe(true);

    expect(cube(1).settings).toEqual([
      { usage: "u1", stage: "plan" },
      { usage: "u3", stage: "implement" },
    ]);
    expect(cube(5).settings).toEqual([{ usage: "u1", stage: "all" }]);
    expect(cube(3).settings).toEqual([{ usage: "u2", stage: "all" }]);
    expect(cube(0).settings).toEqual([{ usage: "u3", stage: "implement" }]);
    expect(cube(4).settings).toEqual([{ usage: "u5", stage: "all" }]);
    expect(cube(2).settings).toEqual([]); // u4 발표 자료는 어디에도 담지 않는다
  });

  it("저장된 프리셋이 있으면 견본 프리셋도 전환 목록도 넣지 않는다", async () => {
    seedDev(store);
    await api.saveUsage(draft("A"));
    seedUsages(store);
    expect(store.get().usages.map((u) => u.name)).toEqual(["A"]);
    expect(store.get().cubes.every((c) => c.settings.length === 0)).toBe(true);
  });

  it("저장 파일에 1개 있으면 attachPersist 뒤 seedUsages를 불러도 1개", async () => {
    attachPersist(store, dir);
    await api.saveUsage(draft("A"));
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
    expect(again.st.get().cubes[1]!.settings).toEqual([
      { usage: "u1", stage: "plan" },
      { usage: "u3", stage: "implement" },
    ]);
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
