import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_FRAMES, type Cube, type LedPic, type UsageDraft } from "@cubespace/protocol";
import { createApi, type Side } from "../src/api";
import { attachPersist, DATA_FILE, loadData } from "../src/persist";
import { createStore } from "../src/store";
import { anyDir, noAccount, defaultLibrary, noCloud, noSkills } from "./rig";

const side: Side = {
  padCubes: () => [],
  tryPair() {},
  find: () => false,
  command() {},
  skills: noSkills,
  account: noAccount,
  isDir: anyDir,
  cloud: noCloud,
  library: defaultLibrary,
};

const pic: LedPic = { loop: true, palette: ["#00FF00"], frames: [{ ms: 50, px: Array<number>(64).fill(1) }] };
const bad = { loop: false, palette: [], frames: [] };

const draft = (): UsageDraft => ({
  name: "프리셋",
  purpose: "",
  frame: "dev",
  priorities: ["꼼꼼함"],
  flags: [],
  stages: DEFAULT_FRAMES[0]!.stages.map(({ key, title, access }) => ({
    key,
    title,
    access,
    tasks: ["할 일"],
    skills: [],
  })),
});

const cubeA = (): Cube => ({
  slot: 0,
  name: "A",
  mac4: "A2:F0",
  link: "up",
  battPct: 80,
  battLevel: "ok",
  state: "idle",
  mode: "window",
  xy: null,
  window: null,
  icon: "heart",
  docked: false,
  charging: false,
  settings: [],
  current: 0,
  effort: 1,
});

let dir: string;
const file = () => join(dir, DATA_FILE);
const raw = () => JSON.parse(readFileSync(file(), "utf8")) as Record<string, unknown>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-led-"));
});

// 저장 파일을 한 번 만든 뒤 고쳐 쓴다
type Raw = { led?: unknown; usages: { led?: unknown }[]; cubes: { sentScenes?: unknown }[] };
async function seedFile(edit: (d: Raw) => void) {
  const st = createStore();
  st.change((s) => s.cubes.push(cubeA()));
  attachPersist(st, dir);
  await createApi(st, side).saveUsage(draft());
  const d = raw() as unknown as Raw;
  edit(d);
  writeFileSync(file(), JSON.stringify(d));
}

describe("LED 그림 저장", () => {
  it("led 칸이 없는 옛 파일도 읽고 led는 기본값", async () => {
    await seedFile((d) => {
      delete d.led;
    });
    const st = createStore();
    expect(attachPersist(st, dir)).toBe(true);
    expect(st.get().led).toEqual({ scenes: {}, apps: {} });
    expect(st.get().usages).toHaveLength(1);
  });

  it("틀린 그림(장면 · 앱 · 프리셋)과 저장 장면이 아닌 번호만 버리고 나머지는 남긴다", async () => {
    await seedFile((d) => {
      d.led = { scenes: { 6: pic, 7: bad, 0: pic, 255: pic }, apps: { "a.exe": pic, "b.exe": bad } };
      d.usages[0].led = bad;
      d.cubes[0].sentScenes = { 6: 1, 0: 2 };
    });
    const l = loadData(dir)!;
    expect(l.led).toEqual({ scenes: { 6: pic }, apps: { "a.exe": pic } });
    expect(l.usages).toHaveLength(1);
    expect(l.usages[0]!.led).toBeUndefined();
    expect(l.cubes[0]!.sentScenes).toEqual({ 6: 1 });
  });

  it("led · sentScenes · 프리셋 led가 저장 뒤 다시 읽어도 같다, ledSync는 저장하지 않는다", async () => {
    const st = createStore();
    st.change((s) => s.cubes.push(cubeA()));
    attachPersist(st, dir);
    const api = createApi(st, side);
    await api.setScenePic(6, pic);
    await api.setAppPic("a.exe", pic);
    const id = await api.saveUsage({ ...draft(), led: pic });
    st.change((s) => {
      s.cubes[0]!.sentScenes = { 6: 99 };
      s.ledSync = [{ cubeId: "A2:F0", scene: 6, state: "ok" }];
    });
    expect(JSON.stringify(raw())).not.toContain("ledSync");

    const st2 = createStore();
    expect(attachPersist(st2, dir)).toBe(true);
    expect(st2.get().led).toEqual({ scenes: { 6: pic }, apps: { "a.exe": pic } });
    expect(st2.get().cubes[0]!.sentScenes).toEqual({ 6: 99 });
    expect(st2.get().usages.find((u) => u.id === id)?.led).toEqual(pic);
    expect(st2.get().ledSync).toEqual([]);
  });
});
