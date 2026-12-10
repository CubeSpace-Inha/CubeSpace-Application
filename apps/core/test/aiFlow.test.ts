import { describe, expect, it } from "vitest";
import { flowOf, skillReads, TEXT_MAX } from "../src/aiFlow";

// Codex 항목(ThreadItem) → 흐름 한 줄

const SKILL = "/data/ai/run-1/k1/SKILL.md";
const ctx = { skillFiles: new Map([[SKILL, "k1"]]), called: new Set<string>() };
const msg = (text: string, phase: string | null = "commentary") => ({ type: "agentMessage", id: "m1", text, phase });
const cmd = (actions: unknown[], command = "/bin/zsh -lc 'ls src'") => ({
  type: "commandExecution",
  id: "c1",
  command,
  commandActions: actions,
  status: "inProgress",
});

describe("flowOf", () => {
  it("글 상한은 4,000자다", () => expect(TEXT_MAX).toBe(4000));

  it("agentMessage는 끝났을 때만: final_answer는 end, 그 밖은 say. 빈 글은 버린다", () => {
    expect(flowOf(msg("볼게요"), "completed", ctx)).toEqual({ id: "m1", kind: "say", text: "볼게요" });
    expect(flowOf(msg("볼게요", null), "completed", ctx)).toEqual({ id: "m1", kind: "say", text: "볼게요" });
    expect(flowOf(msg("끝났어요", "final_answer"), "completed", ctx)).toEqual({
      id: "m1",
      kind: "end",
      text: "끝났어요",
    });
    expect(flowOf(msg("볼게요"), "started", ctx)).toBeNull();
    expect(flowOf(msg(""), "completed", ctx)).toBeNull();
    expect(flowOf(msg(" \n "), "completed", ctx)).toBeNull();
  });

  it("말이 4,000자를 넘으면 자른다", () => {
    const row = flowOf(msg("가".repeat(5000), "final_answer"), "completed", ctx);
    expect(row).toEqual({ id: "m1", kind: "end", text: "가".repeat(4000) });
  });

  it("임시 폴더의 SKILL.md 읽기는 스킬 줄: 직접 부른 것은 user, 아니면 self. 읽는 동안 busy", () => {
    const read = cmd([{ type: "read", command: `cat ${SKILL}`, name: "SKILL.md", path: SKILL }]);
    expect(flowOf(read, "started", ctx)).toEqual({ id: "c1", kind: "skill", skill: "k1", by: "self", busy: true });
    expect(flowOf(read, "completed", ctx)).toEqual({ id: "c1", kind: "skill", skill: "k1", by: "self", busy: false });
    const called = { ...ctx, called: new Set(["k1"]) };
    expect(flowOf(read, "completed", called)).toEqual({
      id: "c1",
      kind: "skill",
      skill: "k1",
      by: "user",
      busy: false,
    });
  });

  it("여러 행동 가운데 하나라도 스킬 파일 읽기면 그 스킬 줄이다(처음 것). 줄은 항목 하나에 하나", () => {
    const SKILL2 = "/data/ai/run-1/k2/SKILL.md";
    const two = { ...ctx, skillFiles: new Map([...ctx.skillFiles, [SKILL2, "k2"]]), called: new Set(["k2"]) };
    const list = { type: "listFiles", command: "ls /data/ai/run-1/k1", path: "/data/ai/run-1/k1" };
    const read = (path: string) => ({ type: "read", command: `cat ${path}`, name: "SKILL.md", path });
    expect(flowOf(cmd([list, read(SKILL)]), "started", ctx)).toEqual({
      id: "c1",
      kind: "skill",
      skill: "k1",
      by: "self",
      busy: true,
    });
    expect(flowOf(cmd([list, read("/w/a.ts"), read(SKILL2), read(SKILL)]), "completed", two)).toEqual({
      id: "c1",
      kind: "skill",
      skill: "k2",
      by: "user",
      busy: false,
    });
    // 스킬 파일 읽기가 없으면 지금처럼 첫 행동이 가른다
    expect(flowOf(cmd([list, read("/w/a.ts")]), "completed", ctx)).toMatchObject({ kind: "act", verb: "list" });
  });

  it("임시 폴더 밖이나 이름만 같은 다른 폴더의 SKILL.md는 그냥 읽음이다", () => {
    for (const path of ["/data/skills/k1/SKILL.md", "/other/ai/run-1/k1/SKILL.md", "/data/ai/run-1/k1/SKILL.md.bak"])
      expect(flowOf(cmd([{ type: "read", command: "cat", name: "SKILL.md", path }]), "completed", ctx)).toEqual({
        id: "c1",
        kind: "act",
        verb: "read",
        text: "SKILL.md",
        busy: false,
      });
  });

  it("첫 행동으로 가른다: 읽음은 파일 이름, 목록은 경로(없으면 .), 찾음은 찾는 말(없으면 빈 글)", () => {
    const first = (a: object, phase: "started" | "completed" = "started") =>
      flowOf(cmd([a, { type: "read", command: "cat b", name: "b.ts", path: "/w/b.ts" }]), phase, ctx);
    expect(first({ type: "read", command: "cat a", name: "a.ts", path: "/w/src/a.ts" })).toEqual({
      id: "c1",
      kind: "act",
      verb: "read",
      text: "a.ts",
      busy: true,
    });
    expect(first({ type: "listFiles", command: "ls src", path: "src" })).toMatchObject({ verb: "list", text: "src" });
    expect(first({ type: "listFiles", command: "ls", path: null })).toMatchObject({ verb: "list", text: "." });
    expect(first({ type: "listFiles", command: "ls" })).toMatchObject({ verb: "list", text: "." });
    expect(first({ type: "search", command: "rg x", query: "password", path: "src" }, "completed")).toEqual({
      id: "c1",
      kind: "act",
      verb: "search",
      text: "password",
      busy: false,
    });
    expect(first({ type: "search", command: "rg", query: null, path: null })).toMatchObject({
      verb: "search",
      text: "",
    });
  });

  it("모르는 행동이거나 행동이 없으면 실행: 명령 글을 120자에서 자른다", () => {
    expect(flowOf(cmd([{ type: "unknown", command: "pnpm test" }], "pnpm test"), "started", ctx)).toEqual({
      id: "c1",
      kind: "act",
      verb: "run",
      text: "pnpm test",
      busy: true,
    });
    const long = "x".repeat(300);
    expect(flowOf(cmd([], long), "completed", ctx)).toEqual({
      id: "c1",
      kind: "act",
      verb: "run",
      text: "x".repeat(120),
      busy: false,
    });
    expect(flowOf({ ...cmd([]), commandActions: undefined }, "completed", ctx)).toMatchObject({ verb: "run" });
  });

  it("다른 칸의 글도 4,000자에서 자른다", () => {
    const q = "q".repeat(5000);
    expect(flowOf(cmd([{ type: "search", command: "rg", query: q }]), "started", ctx)).toMatchObject({
      text: "q".repeat(4000),
    });
    expect(flowOf(cmd([{ type: "read", command: "cat", name: q, path: "/w/q" }]), "started", ctx)).toMatchObject({
      text: "q".repeat(4000),
    });
  });

  it("fileChange는 고침: 첫 파일 경로, 둘 이상이면 ' 외 N개'", () => {
    const change = (...paths: string[]) => ({
      type: "fileChange",
      id: "f1",
      changes: paths.map((path) => ({ path, kind: { type: "update" }, diff: "" })),
      status: "inProgress",
    });
    expect(flowOf(change("src/Login.tsx"), "started", ctx)).toEqual({
      id: "f1",
      kind: "act",
      verb: "edit",
      text: "src/Login.tsx",
      busy: true,
      changes: [{ path: "src/Login.tsx", kind: "update" }],
    });
    expect(flowOf(change("a.ts", "b.ts", "c.ts"), "completed", ctx)).toEqual({
      id: "f1",
      kind: "act",
      verb: "edit",
      text: "a.ts 외 2개",
      busy: false,
      changes: ["a.ts", "b.ts", "c.ts"].map((path) => ({ path, kind: "update" })),
    });
  });

  it("그 밖의 종류와 모양이 틀린 항목은 null", () => {
    for (const type of ["reasoning", "plan", "userMessage", "webSearch", "mcpToolCall", "imageView"])
      expect(flowOf({ type, id: "x", text: "글" }, "completed", ctx)).toBeNull();
    for (const bad of [null, undefined, "agentMessage", 3, { type: "agentMessage", text: "id 없음" }])
      expect(flowOf(bad, "completed", ctx)).toBeNull();
  });
});

describe("skillReads", () => {
  it("skillReads는 한 명령이 읽은 스킬을 모두 돌려준다", () => {
    const B = "/data/ai/run-1/k2/SKILL.md";
    const files = new Map([
      [SKILL, "k1"],
      [B, "k2"],
    ]);
    const read = (path: string) => ({ type: "read", command: `cat ${path}`, name: "SKILL.md", path });
    expect(skillReads(cmd([{ type: "listFiles", path: "." }, read(SKILL), read(B), read(SKILL)]), files)).toEqual([
      "k1",
      "k2",
    ]);
    expect(skillReads(cmd([read("/etc/hosts")]), files)).toEqual([]);
    expect(skillReads(msg("글", "final_answer"), files)).toEqual([]);
    expect(skillReads(null, files)).toEqual([]);
  });
});
