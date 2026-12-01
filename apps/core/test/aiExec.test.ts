import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachPersist, DATA_FILE, type Persisted } from "../src/persist";
import { createStore } from "../src/store";
import { A, rig } from "./rig";

// AI 작업을 Codex로 돌리는 실행기(스펙 13.24)와 그 앞의 startAi API 검사

const dirs: string[] = [];
const freshDir = (name: string) => {
  const d = mkdtempSync(join(tmpdir(), `aiexec-${name}-`));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("startAi API", () => {
  let r: Awaited<ReturnType<typeof rig>>;
  let folders: string[];
  beforeEach(async () => {
    vi.useFakeTimers();
    folders = [];
    r = await rig({}, { isDir: (p) => (folders.push(p), p === "/ok") });
    r.store.change((s) => {
      s.cubes[0]!.mode = "ai";
      s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
      s.settings.prefs.workDir = "/ok";
    });
  });
  afterEach(() => vi.useRealTimers());
  const a = () => r.cube(A);

  it("큐브 · 글 · 계정 · 작업 폴더 · 폴더 있음 · 작업 규칙 차례로 거절하고 거절하면 상태가 그대로다", async () => {
    r.store.change((s) => {
      s.account = { state: "none", plan: null };
      s.settings.prefs.workDir = "";
      s.cubes[0]!.mode = "window";
    });
    await expect(r.api.startAi(9 as 0, " ")).rejects.toThrow("슬롯 9에 큐브 없음");
    await expect(r.api.startAi(0, " \n ")).rejects.toThrow("할 일을 적어 주세요");
    await expect(r.api.startAi(0, "일")).rejects.toThrow("이 PC에 Codex가 없어요");
    for (const state of ["off", "wait"] as const) {
      r.store.change((s) => (s.account = { state, plan: null }));
      await expect(r.api.startAi(0, "일")).rejects.toThrow("ChatGPT 계정을 연결해 주세요");
    }
    r.store.change((s) => (s.account = { state: "on", plan: "plus" }));
    await expect(r.api.startAi(0, "일")).rejects.toThrow("작업 폴더를 골라 주세요");
    r.store.change((s) => (s.settings.prefs.workDir = "/gone"));
    await expect(r.api.startAi(0, "일")).rejects.toThrow("작업 폴더를 찾을 수 없어요");
    expect(folders).toEqual(["/gone"]);
    r.store.change((s) => (s.settings.prefs.workDir = "/ok"));
    await expect(r.api.startAi(0, "일")).rejects.toThrow("AI 모드에서만 작업을 시킬 수 있어요");
    expect(a().ai).toBeUndefined();
    r.store.change((s) => (s.cubes[0]!.mode = "ai"));
    await r.api.startAi(0, "일");
    expect(a().ai).toMatchObject({ phase: "run", task: "일", usage: "u1", stage: "plan", name: "웹 앱 개발" });
  });

  it("같은 큐브에 둘을 동시에 시키면 하나만 통과한다", async () => {
    const got = await Promise.allSettled([r.api.startAi(0, "첫 일"), r.api.startAi(0, "둘째 일")]);
    expect(got.map((x) => x.status)).toEqual(["fulfilled", "rejected"]);
    expect((got[1] as PromiseRejectedResult).reason).toEqual(new Error("이미 일하는 중이에요"));
    expect(a().ai).toMatchObject({ phase: "run", task: "첫 일" });
  });
});

describe("저장", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("setPrefs({ workDir })가 저장 파일에 남고 다시 켜면 되살아난다. Cube.ai는 저장 파일에 없다", async () => {
    const dir = freshDir("persist");
    const r = await rig();
    attachPersist(r.store, dir);
    r.store.change((s) => {
      s.cubes[0]!.mode = "ai";
      s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
    });
    await r.api.setPrefs({ workDir: "/Users/me/project" });
    await r.api.startAi(0, "일");
    expect(r.cube(A).ai?.phase).toBe("run");
    const saved = JSON.parse(readFileSync(join(dir, DATA_FILE), "utf8")) as Persisted;
    expect(saved.prefs.workDir).toBe("/Users/me/project");
    expect(JSON.stringify(saved)).not.toContain('"ai":');
    expect(JSON.stringify(saved)).not.toContain('"flow":');
    const back = createStore();
    attachPersist(back, dir);
    expect(back.get().settings.prefs.workDir).toBe("/Users/me/project");
    expect(back.get().cubes[0]!.ai).toBeUndefined();
  });
});
