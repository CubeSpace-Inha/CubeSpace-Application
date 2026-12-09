import { describe, expect, it } from "vitest";
import { answerAi, AI_STEPS, clearAi, dialAi, failAi, startAi, stepAi, stopAi, tapAi } from "../src/ai";
import { DEFAULT_FRAMES, frameInfos } from "../src/library";
import { selectCubePreset } from "../src/presetRotation";
import type { Cube, Snapshot, Usage } from "../src/snapshot";

// 개발 틀(dev)의 프리셋. 과정마다 [key, 적힌 권한, 스킬]. 적힌 권한은 일부러 틀과 다르게 둘 수 있다
const usage = (id: string, ...stages: [string, "read" | "write", string[]?][]) =>
  ({
    id,
    name: `이름 ${id}`,
    frame: "dev",
    stages: stages.map(([key, access, skills]) => ({ key, title: `제목 ${key}`, access, skills: skills ?? [] })),
  }) as Usage;
const s = {
  pad: { session: "up", fw: "", badSensors: [] } as Snapshot["pad"],
  settings: { prefs: { workDir: "/w" } } as Snapshot["settings"],
  frames: frameInfos(DEFAULT_FRAMES),
  usages: [
    usage("u1", ["plan", "read"], ["design", "read"], ["implement", "write", ["k1"]], ["review", "read"]),
    usage("u2", ["plan", "read"], ["design", "read"], ["implement", "write"], ["review", "read"]),
    usage("u3", ["plan", "write"], ["design", "read"], ["implement", "write"], ["review", "read"]),
    usage("u4", ["plan", "read"], ["deploy", "write"]),
    { ...usage("u5", ["do", "write"]), frame: "gone" },
  ],
} as Snapshot;

const cube = (more: Partial<Cube> = {}): Cube =>
  ({
    slot: 0,
    mode: "ai",
    xy: [40, 60],
    link: "up",
    settings: [{ usage: "u1", stage: "implement" }],
    current: 0,
    effort: 1,
    ...more,
  }) as Cube;
const run = (c: Cube, n: number) => {
  for (let i = 0; i < n; i++) stepAi(s, c);
};

const begun = (more: Partial<Cube> = {}, task = "일") => {
  const c = cube(more);
  startAi(s, c, task);
  return c;
};

describe("startAi", () => {
  it("run 0단계로 시작하고 지금 줄 · 프리셋 이름 · 범위의 과정 · 작업 폴더를 담으며 앞의 작업을 바꾼다", () => {
    const c = cube({
      ai: { ...begun().ai!, phase: "done", task: "옛", step: 6, flow: [{ id: "x", kind: "say", text: "옛 말" }] },
    });
    startAi(s, c, "일");
    expect(c.ai).toEqual({
      id: expect.any(String),
      phase: "run",
      task: "일",
      step: 0,
      usage: "u1",
      stage: "implement",
      name: "이름 u1",
      frame: "dev",
      frameVersion: 1,
      stages: [{ key: "implement", title: "제목 implement", access: "write", skills: ["k1"] }],
      at: 0,
      flow: [],
      workDir: "/w",
      read: [],
    });
  });

  it("범위가 과정 하나면 그 과정만, 전체면 모두를 차례대로 담고 권한은 틀의 것이다", () => {
    expect(begun({ settings: [{ usage: "u3", stage: "plan" }] }).ai!.stages).toEqual([
      { key: "plan", title: "제목 plan", access: "read", skills: [] },
    ]);
    const all = begun({ settings: [{ usage: "u3", stage: "all" }] }).ai!;
    expect(all).toMatchObject({ usage: "u3", stage: "all", at: 0 });
    expect(all.stages.map((x) => [x.key, x.access])).toEqual([
      ["plan", "read"],
      ["design", "read"],
      ["implement", "write"],
      ["review", "read"],
    ]);
  });

  it("담는 스킬 목록은 프리셋과 따로 쥔다", () => {
    const c = begun();
    c.ai!.stages[0]!.skills.push("k2");
    expect(s.usages[0]!.stages[2]!.skills).toEqual(["k1"]);
  });

  it("startAi는 틀 id와 틀 판을 남긴다", () => {
    const ai = begun({ settings: [{ usage: "u3", stage: "all" }] }).ai!;
    expect(ai.frame).toBe("dev");
    expect(ai.frameVersion).toBe(1);
    const newer = { ...s, frames: s.frames.map((f) => (f.id === "dev" ? { ...f, version: 3 } : f)) };
    const c = cube();
    startAi(newer, c, "일");
    expect(c.ai!.frameVersion).toBe(3);
  });

  it.each([
    ["AI 모드가 아니면", { mode: "window" as const }, "AI 모드에서만 작업을 시킬 수 있어요"],
    ["패드 밖이면", { xy: null }, "패드 위에 올려야 작업을 시킬 수 있어요"],
    ["연결이 끊겼으면", { link: "down" as const }, "연결이 끊겨 있어 작업을 시킬 수 없어요"],
    ["세팅이 없으면", { settings: [] }, "큐브에 담은 프리셋이 없어요"],
    ["없는 프리셋을 가리키면", { settings: [{ usage: "nope", stage: "all" }] }, "큐브에 담은 프리셋이 없어요"],
    ["과정이 틀에 없으면", { settings: [{ usage: "u4", stage: "all" }] }, "프리셋의 과정이 틀과 달라요"],
    [
      "과정이 틀과 다른 프리셋의 맞는 과정이어도",
      { settings: [{ usage: "u4", stage: "plan" }] },
      "프리셋의 과정이 틀과 달라요",
    ],
    ["없는 과정을 가리키면", { settings: [{ usage: "u2", stage: "nope" }] }, "프리셋의 과정이 틀과 달라요"],
    ["틀을 모르면", { settings: [{ usage: "u5", stage: "all" }] }, "틀을 찾을 수 없어요"],
  ])("%s 이유를 적어 거절한다", (_, more, why) => {
    const c = cube(more);
    expect(() => startAi(s, c, "일")).toThrow(why);
    expect(c.ai).toBeUndefined();
  });

  it("패드가 PC와 끊겼으면 거절한다(큐브 자리 · 연결은 끊기기 전 값이 남아 있다)", () => {
    const c = cube();
    expect(() => startAi({ ...s, pad: { ...s.pad, session: "lost" } }, c, "일")).toThrow("패드가 연결돼 있지 않아요");
    expect(c.ai).toBeUndefined();
  });

  it("이미 run · ask면 거절하고 작업은 그대로다", () => {
    const c = begun();
    expect(() => startAi(s, c, "다른 일")).toThrow("이미 일하는 중이에요");
    c.ai!.phase = "ask";
    expect(() => startAi(s, c, "다른 일")).toThrow("이미 일하는 중이에요");
    expect(c.ai).toMatchObject({ phase: "ask", task: "일" });
    for (const phase of ["done", "halt", "fail"] as const) {
      c.ai!.phase = phase;
      startAi(s, c, "다음 일");
      expect(c.ai).toMatchObject({ phase: "run", task: "다음 일" });
    }
  });
});

describe("stepAi", () => {
  it("읽기 과정은 묻지 않고 6걸음 뒤 done", () => {
    const c = cube({ settings: [{ usage: "u1", stage: "plan" }] });
    startAi(s, c, "일");
    run(c, AI_STEPS - 1);
    expect(c.ai).toMatchObject({ phase: "run", step: 5 });
    run(c, 1);
    expect(c.ai).toMatchObject({ phase: "done", step: AI_STEPS });
  });

  it("쓰기 과정은 2걸음째에서 한 번만 묻는다", () => {
    const c = cube();
    startAi(s, c, "일");
    run(c, 2);
    expect(c.ai).toMatchObject({ phase: "run", step: 2 });
    run(c, 1);
    expect(c.ai).toMatchObject({ phase: "ask", step: 2, ask: { q: "파일을 고쳐도 될까요?", d: "일" } });
    run(c, 3); // 묻는 동안은 걸음이 없다
    expect(c.ai).toMatchObject({ phase: "ask", step: 2 });
    answerAi(c, true);
    expect(c.ai).toMatchObject({ phase: "run", step: 2 });
    expect(c.ai!.ask).toBeUndefined();
    run(c, AI_STEPS - 2);
    expect(c.ai!.phase).toBe("done");
  });

  it("다음 프리셋을 골라도 실행 중인 쓰기 과정은 확인을 요청한다", () => {
    const c = begun();
    selectCubePreset(s, c, "u2", "all");
    run(c, 3);
    expect(c.ai!.phase).toBe("ask");
  });

  it("읽기 작업 중에 쓰기 프리셋으로 교체해도 진행 중인 작업은 계속 읽기로 돈다", () => {
    const c = begun({ settings: [{ usage: "u2", stage: "plan" }] });
    selectCubePreset(s, c, "u1", "implement");
    run(c, AI_STEPS);
    expect(c.ai!.phase).toBe("done");
  });

  it("전체 과정은 첫 과정으로 쓰기 여부를 본다. 모르면 쓰기로 본다", () => {
    const all = cube({ settings: [{ usage: "u2", stage: "all" }] });
    startAi(s, all, "일");
    run(all, 3);
    expect(all.ai!.phase).toBe("run"); // u2 첫 과정 plan = 읽기
    const lost = begun({ settings: [{ usage: "u2", stage: "all" }] });
    const deleted = { ...s, usages: s.usages.filter((u) => u.id !== "u2") };
    for (let i = 0; i < 3; i++) stepAi(deleted, lost);
    expect(lost.ai!.phase).toBe("ask");
  });

  it("run이 아니면 아무 일도 없다", () => {
    const c = cube();
    stepAi(s, c);
    expect(c.ai).toBeUndefined();
    c.ai = { ...begun().ai!, phase: "halt", step: 1 };
    stepAi(s, c);
    expect(c.ai.step).toBe(1);
  });
});

describe("answerAi · stopAi · failAi · clearAi", () => {
  const asking = () => {
    const c = cube();
    startAi(s, c, "일");
    run(c, 3);
    return c;
  };

  it("아니오는 halt, ask를 지운다", () => {
    const c = asking();
    answerAi(c, false);
    expect(c.ai).toMatchObject({ phase: "halt", task: "일" });
    expect(c.ai!.ask).toBeUndefined();
  });

  it("ask가 아니면 답은 무시한다", () => {
    const c = cube();
    startAi(s, c, "일");
    answerAi(c, false);
    expect(c.ai!.phase).toBe("run");
  });

  it("stopAi는 run · ask만 멈춘다", () => {
    const a = asking();
    stopAi(a);
    expect(a.ai!.phase).toBe("halt");
    const r = cube();
    startAi(s, r, "일");
    stopAi(r);
    expect(r.ai!.phase).toBe("halt");
    r.ai!.phase = "done";
    stopAi(r);
    expect(r.ai!.phase).toBe("done");
  });

  it("failAi는 돌고 있는 작업만 실패로 둔다", () => {
    const c = asking();
    failAi(c);
    expect(c.ai).toMatchObject({ phase: "fail" });
    expect(c.ai!.ask).toBeUndefined();
    c.ai!.phase = "done";
    failAi(c);
    expect(c.ai!.phase).toBe("done");
  });

  it("clearAi는 ai와 effortEdit를 지운다", () => {
    const c = asking();
    c.effortEdit = true;
    clearAi(c);
    expect(c.ai).toBeUndefined();
    expect(c.effortEdit).toBeUndefined();
  });
});

describe("tapAi", () => {
  const asking = () => {
    const c = cube();
    startAi(s, c, "일");
    run(c, 3);
    return c;
  };

  it("한 번: 묻는 중이면 예, 아니면 아무 일도 없다", () => {
    const c = asking();
    expect(tapAi(c, 1)).toBe("yes");
    expect(c.ai!.phase).toBe("run");
    expect(tapAi(c, 1)).toBe("none");
    expect(tapAi(cube(), 1)).toBe("none");
  });

  it("두 번: 묻는 중이면 아니오, 돌고 있으면 무시, 그 밖에는 모드 전환", () => {
    const c = asking();
    expect(tapAi(c, 2)).toBe("no");
    expect(c.ai!.phase).toBe("halt");
    expect(tapAi(c, 2)).toBe("toggle");
    const r = cube();
    startAi(s, r, "일");
    expect(tapAi(r, 2)).toBe("none");
    expect(tapAi(cube(), 2)).toBe("toggle");
    expect(tapAi(cube({ mode: "window" }), 2)).toBe("toggle");
  });

  it("세 번: AI 모드 · 패드 위 · 연결 · ask 아님일 때만 생각 세기 고치기를 켜고 끈다", () => {
    const c = cube();
    expect(tapAi(c, 3)).toBe("effort");
    expect(c.effortEdit).toBe(true);
    expect(tapAi(c, 3)).toBe("effort");
    expect(c.effortEdit).toBeUndefined();
    for (const more of [{ mode: "window" as const }, { xy: null }, { link: "down" as const }]) {
      const x = cube(more);
      expect(tapAi(x, 3)).toBe("none");
      expect(x.effortEdit).toBeUndefined();
    }
    expect(tapAi(asking(), 3)).toBe("none");
  });
});

describe("dialAi", () => {
  it("고치는 중 0에서 벗어날 때 한 단계만 바꾸고 0..2에서 멈춘다", () => {
    const c = cube({ effortEdit: true });
    expect(dialAi(c, 0, 1)).toBe(true);
    expect(c.effort).toBe(2);
    expect(dialAi(c, 0, 2)).toBe(true);
    expect(c.effort).toBe(2); // 위 끝
    expect(dialAi(c, 1, 1)).toBe(true); // 같은 단계 되풀이
    expect(dialAi(c, 1, 2)).toBe(true); // 0이 아닌 사이 바뀜
    expect(dialAi(c, 2, 0)).toBe(true);
    expect(c.effort).toBe(2);
    dialAi(c, 0, -2);
    dialAi(c, 0, -1);
    dialAi(c, 0, -1);
    expect(c.effort).toBe(0);
  });

  it("고치지 않을 때 run · ask면 무시(처리함), 아니면 고르기에 넘긴다", () => {
    const c = cube();
    expect(dialAi(c, 0, 1)).toBe(false);
    startAi(s, c, "일");
    expect(dialAi(c, 0, 1)).toBe(true);
    run(c, 3);
    expect(dialAi(c, 0, 1)).toBe(true);
    answerAi(c, false);
    expect(dialAi(c, 0, 1)).toBe(false);
    expect(c.effort).toBe(1);
  });
});

it("실행창에서 고른 모델은 이번 작업에만 쓰고 이전 모델의 세기를 상속하지 않는다", () => {
  const snap = structuredClone(s);
  const preset = snap.usages[0]!;
  preset.runSettings = { model: "first", effort: "high", webSearch: true };
  const c = cube();
  startAi(snap, c, "일", { model: "second" });
  expect(c.ai!.runSettings).toEqual({ model: "second", webSearch: true });
  expect(preset.runSettings).toEqual({ model: "first", effort: "high", webSearch: true });
});
