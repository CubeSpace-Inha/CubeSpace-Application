import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { FRAMES, providerOf, type FrameId, type Snapshot } from "@cubespace/protocol";
import { createApi, type Side } from "../src/api";
import { attachPersist, DATA_FILE, loadData } from "../src/persist";
import { seedDev, seedUsages } from "../src/seed";
import { createStore } from "../src/store";

const side: Side = { padCubes: () => [], tryPair() {}, command() {}, launch() {} };

function draft(name: string, frame: FrameId = "dev") {
  return {
    name,
    purpose: "",
    frame,
    flags: [],
    stages: FRAMES[frame].stages.map(([key, title, access]) => ({
      key,
      title,
      access,
      provider: providerOf(access),
      md: `# ${key}`,
    })),
  };
}

let dir: string;
let store: ReturnType<typeof createStore>;
let api: ReturnType<typeof createApi>;
const cube = (slot: number) => store.get().cubes[slot]!;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-"));
  store = createStore();
  seedDev(store);
  api = createApi(store, side);
});

describe("용도 API", () => {
  it("저장하면 판 1, 같은 이름으로 다시 저장하면 id는 그대로이고 판 2", async () => {
    const id = await api.saveUsage(draft("웹 앱 개발"));
    expect(await api.saveUsage(draft("  웹 앱 개발 "))).toBe(id);
    const u = store.get().usages;
    expect(u).toHaveLength(1);
    expect(u[0]!.version).toBe(2);
    expect(u[0]!.stages[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("이름은 40자에서 자르고 새 id는 지금 용도와 겹치지 않는다", async () => {
    const a = await api.saveUsage(draft("a".repeat(50)));
    expect(store.get().usages[0]!.name).toHaveLength(40);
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
  it("저장 파일에서 다시 불러온다. 창 제목은 파일에 없다", async () => {
    attachPersist(store, dir);
    store.change((s) => {
      s.windows.push({ id: "w1", app: "notepad", title: "비밀 문서 - 메모장", owner: null, status: "linked" });
    });
    const id = await api.saveUsage(draft("웹 앱 개발"));
    await api.addCubeSetting(2, { usage: id, stage: "plan" });
    const text = readFileSync(join(dir, DATA_FILE), "utf8");
    expect(text).not.toContain("비밀 문서");
    expect(text).not.toContain("windows");

    const store2 = createStore();
    seedDev(store2);
    attachPersist(store2, dir);
    expect(store2.get().usages).toHaveLength(1);
    expect(store2.get().cubes[2]!.settings).toEqual([{ usage: id, stage: "plan" }]);
    expect(store2.get().windows).toEqual([]);
  });

  it("깨진 저장 파일이면 빈 목록으로 시작하고 파일을 .bad로 옮긴다", () => {
    writeFileSync(join(dir, DATA_FILE), '{"v":1,"usages":[{');
    expect(() => attachPersist(store, dir)).not.toThrow();
    expect(store.get().usages).toEqual([]);
    expect(existsSync(join(dir, DATA_FILE + ".bad"))).toBe(true);
    expect(existsSync(join(dir, DATA_FILE))).toBe(false);
  });

  it("v가 다르거나 usages · cubes가 배열이 아니면 못 읽은 것으로 본다", () => {
    for (const bad of [
      '{"v":2,"usages":[],"cubes":[]}',
      '{"v":1,"usages":{},"cubes":[]}',
      '{"v":1,"usages":[],"cubes":1}',
    ]) {
      writeFileSync(join(dir, DATA_FILE), bad);
      expect(loadData(dir)).toBeNull();
      expect(existsSync(join(dir, DATA_FILE + ".bad"))).toBe(true);
    }
  });

  it("바뀌지 않으면 다시 쓰지 않는다", async () => {
    attachPersist(store, dir);
    await api.saveUsage(draft("A"));
    const file = join(dir, DATA_FILE);
    writeFileSync(file, readFileSync(file, "utf8") + " "); // 표식
    store.change((s) => (s.cubes[0]!.battPct = 50));
    expect(readFileSync(file, "utf8").endsWith(" ")).toBe(true);
  });

  it("견본 큐브 없이 다시 켜도, 같은 큐브를 등록하면 저장된 세팅이 돌아온다", async () => {
    attachPersist(store, dir);
    const id = await api.saveUsage(draft("웹 앱 개발"));
    await api.addCubeSetting(0, { usage: id, stage: "all" });
    await api.addCubeSetting(0, { usage: id, stage: "plan" });
    store.change((s) => (s.cubes[0]!.current = 1));

    const store2 = createStore(); // 큐브 0개
    attachPersist(store2, dir);
    store2.change((s) => (s.monitor.no = 2)); // 다른 변경으로 파일이 다시 쓰인다
    store2.change((s) => (s.usages[0]!.purpose = "바뀜"));
    const saved = loadData(dir)!;
    expect(saved.cubes.find((c) => c.mac4 === "A2:F0")!.settings).toHaveLength(2);

    const base = store.get().cubes[0]!;
    store2.change((s) => {
      s.cubes.push({ ...structuredClone(base), settings: [], current: 0 });
    });
    expect(store2.get().cubes[0]!.settings).toEqual([
      { usage: id, stage: "all" },
      { usage: id, stage: "plan" },
    ]);
    expect(store2.get().cubes[0]!.current).toBe(1);
  });

  describe("등록 전 큐브의 저장 세팅은 용도가 바뀌면 같이 정리된다", () => {
    // 큐브 A2:F0에 [{id, design}, {id, all}] (current 1)을 담아 저장한 뒤, 큐브 없는 새 store로 다시 켠다
    async function restart() {
      attachPersist(store, dir);
      const id = await api.saveUsage(draft("X"));
      await api.addCubeSetting(0, { usage: id, stage: "design" });
      await api.addCubeSetting(0, { usage: id, stage: "all" });
      store.change((s) => (s.cubes[0]!.current = 1));
      const store2 = createStore();
      attachPersist(store2, dir);
      return { id, store2, api2: createApi(store2, side), base: store.get().cubes[0]! };
    }
    const register = (st: ReturnType<typeof createStore>, base: Snapshot["cubes"][number]) =>
      st.change((s) => void s.cubes.push({ ...structuredClone(base), settings: [], current: 0 }));

    it("용도를 지우면 등록해도 그 세팅은 돌아오지 않고 파일에도 없다", async () => {
      const { id, store2, api2, base } = await restart();
      await api2.deleteUsage(id);
      expect(JSON.stringify(loadData(dir)!.cubes)).not.toContain(`"${id}"`);
      register(store2, base);
      expect(store2.get().cubes[0]!.settings).toEqual([]);
      expect(store2.get().cubes[0]!.current).toBe(0);
    });

    it("다른 틀로 덮어쓰면 사라진 단계의 세팅만 빠지고 current가 범위 안에 남는다", async () => {
      const { id, store2, api2, base } = await restart();
      await api2.saveUsage(draft("X", "lecture"));
      const onDisk = loadData(dir)!.cubes.find((c) => c.mac4 === "A2:F0")!;
      expect(onDisk.settings).toEqual([{ usage: id, stage: "all" }]);
      expect(onDisk.current).toBe(0);
      register(store2, base);
      expect(store2.get().cubes[0]!.settings).toEqual([{ usage: id, stage: "all" }]);
      expect(store2.get().cubes[0]!.current).toBe(0);
    });
  });

  it("등록을 해제한 큐브의 세팅은 파일에서도 지운다", async () => {
    attachPersist(store, dir);
    const id = await api.saveUsage(draft("A"));
    await api.addCubeSetting(0, { usage: id, stage: "all" });
    await api.unregisterCube(0);
    expect(loadData(dir)!.cubes.some((c) => c.mac4 === "A2:F0")).toBe(false);
  });
});

describe("개발 견본", () => {
  it("저장된 용도가 없을 때만 용도 5개를 넣는다", () => {
    seedUsages(store);
    const u = store.get().usages;
    expect(u).toHaveLength(5);
    expect(u.map((x) => x.name)).toEqual(["웹 앱 개발", "강의 슬라이드", "API 서버 개발", "버그 수정", "실습 자료"]);
    expect(u[1]!.flags).toEqual(["unverified"]);
    expect(u[1]!.stages[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
    seedUsages(store);
    expect(store.get().usages).toHaveLength(5);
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
});
