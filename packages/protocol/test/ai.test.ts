import { describe, expect, it } from "vitest";
import { answerAi, AI_STEPS, clearAi, dialAi, failAi, startAi, stepAi, stopAi, tapAi } from "../src/ai";
import type { Cube, Snapshot, Usage } from "../src/snapshot";

const usage = (id: string, ...stages: [string, "read" | "write"][]) =>
  ({ id, stages: stages.map(([key, access]) => ({ key, access })) }) as Usage;
const s = {
  usages: [usage("u1", ["plan", "read"], ["implement", "write"]), usage("u2", ["plan", "read"])],
} as Snapshot;

const cube = (more: Partial<Cube> = {}): Cube =>
  ({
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

describe("startAi", () => {
  it("run 0단계로 시작하고 앞의 작업을 바꾼다", () => {
    const c = cube({ ai: { phase: "done", task: "옛", step: 6 } });
    startAi(c, "일");
    expect(c.ai).toEqual({ phase: "run", task: "일", step: 0 });
  });

  it.each([
    ["AI 모드가 아니면", { mode: "window" as const }],
    ["패드 밖이면", { xy: null }],
    ["연결이 끊겼으면", { link: "down" as const }],
    ["세팅이 없으면", { settings: [] }],
  ])("%s 이유를 적어 거절한다", (_, more) => {
    const c = cube(more);
    expect(() => startAi(c, "일")).toThrow(/요$/);
    expect(c.ai).toBeUndefined();
  });
});

describe("stepAi", () => {
  it("읽기 과정은 묻지 않고 6걸음 뒤 done", () => {
    const c = cube({ settings: [{ usage: "u1", stage: "plan" }] });
    startAi(c, "일");
    run(c, AI_STEPS - 1);
    expect(c.ai).toMatchObject({ phase: "run", step: 5 });
    run(c, 1);
    expect(c.ai).toMatchObject({ phase: "done", step: AI_STEPS });
  });

  it("쓰기 과정은 2걸음째에서 한 번만 묻는다", () => {
    const c = cube();
    startAi(c, "일");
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

  it("전체 과정은 첫 과정으로 쓰기 여부를 본다. 모르면 쓰기로 본다", () => {
    const all = cube({ settings: [{ usage: "u2", stage: "all" }] });
    startAi(all, "일");
    run(all, 3);
    expect(all.ai!.phase).toBe("run"); // u2 첫 과정 plan = 읽기
    const lost = cube({ settings: [{ usage: "nope", stage: "all" }] });
    startAi(lost, "일");
    run(lost, 3);
    expect(lost.ai!.phase).toBe("ask");
  });

  it("run이 아니면 아무 일도 없다", () => {
    const c = cube();
    stepAi(s, c);
    expect(c.ai).toBeUndefined();
    c.ai = { phase: "halt", task: "일", step: 1 };
    stepAi(s, c);
    expect(c.ai.step).toBe(1);
  });
});

describe("answerAi · stopAi · failAi · clearAi", () => {
  const asking = () => {
    const c = cube();
    startAi(c, "일");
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
    startAi(c, "일");
    answerAi(c, false);
    expect(c.ai!.phase).toBe("run");
  });

  it("stopAi는 run · ask만 멈춘다", () => {
    const a = asking();
    stopAi(a);
    expect(a.ai!.phase).toBe("halt");
    const r = cube();
    startAi(r, "일");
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
    startAi(c, "일");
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
    startAi(r, "일");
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
    startAi(c, "일");
    expect(dialAi(c, 0, 1)).toBe(true);
    run(c, 3);
    expect(dialAi(c, 0, 1)).toBe(true);
    answerAi(c, false);
    expect(dialAi(c, 0, 1)).toBe(false);
    expect(c.effort).toBe(1);
  });
});
