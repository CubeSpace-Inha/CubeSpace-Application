import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRunArchive, failAi, type LedCommand } from "@cubespace/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_STEP_MS, EFFORT_EDIT_MS } from "../src/aiRun";
import { attachPersist, DATA_FILE, type Persisted } from "../src/persist";
import { seedDev } from "../src/seed";
import { createStore } from "../src/store";
import { A, B, rig } from "./rig";

// 큐브의 AI 작업(견본 흐름)과 윗면 두드림 · 다이얼 · 생각 세기

let r: Awaited<ReturnType<typeof rig>>;

beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
  // 큐브 A를 AI 모드로: 패드 위 · 연결됨 · 세팅 하나(u1 구현 = 쓰기)
  r.store.change((s) => {
    const c = s.cubes[0]!;
    c.mode = "ai";
    c.settings = [{ usage: "u1", stage: "implement" }];
    c.current = 0;
  });
});
afterEach(() => vi.useRealTimers());

const a = () => r.cube(A);
const tap = (n: "tap1" | "tap" | "tap3") => r.pad.send(n, { id: A });
const dial = (level: -2 | -1 | 0 | 1 | 2) => r.pad.send("dial", { id: A, level });
const leds = () => r.pad.sent("led") as LedCommand[];
const ledOf = () =>
  leds()
    .filter((l) => l.cubeId === A)
    .at(-1)!;
const errors = () => r.pad.sent("error");
// 묻는 중 큐브 윗면은 ✓와 ✗를 번갈아 보인다(어느 쪽인지는 시각에 달렸다)
const CHECK_OR_CROSS = expect.toSatisfy(
  (g: unknown) => Array.isArray(g) && g.length === 8 && g.some((row) => row.includes("#")),
);
// 묻는 단계까지(걸음 2번 + 묻기)
const toAsk = async () => {
  await r.api.startAi(0, "버그 고치기");
  vi.advanceTimersByTime(AI_STEP_MS * 3);
};

describe("견본 흐름", () => {
  it("전체 과정은 보내기 전 큐브 한 번 두드림으로 단계 확인을 선택하고 LED로 표시한다", async () => {
    r.store.change((s) => {
      s.cubes[0]!.settings[0]!.stage = "all";
    });
    tap("tap1");
    expect(a().reviewPreset).toBe("u1");
    expect(ledOf().glyph).toBe("?");
    await r.api.startAi(0, "일");
    expect(a().ai?.progression).toBe("review");
    vi.advanceTimersByTime(AI_STEP_MS * 6);
    expect(a().ai?.ask?.kind).toBe("stage");
    expect(ledOf()).toMatchObject({ glyph: CHECK_OR_CROSS, blink: false }); // 과정 확인 질문도 ✓와 ✗
    tap("tap1");
    expect(a().ai?.asked).toBeUndefined();
    expect(ledOf().glyph).toBe("2");
  });

  it("700 ms마다 한 걸음, 쓰기 과정은 묻는 곳에서 멈춘다", async () => {
    await r.api.startAi(0, "버그 고치기");
    expect(a().ai).toEqual({
      id: expect.any(String),
      phase: "run",
      task: "버그 고치기",
      step: 0,
      usage: "u1",
      stage: "implement",
      name: "웹 앱 개발",
      frame: "dev",
      frameVersion: 2,
      stages: [
        {
          tasks: expect.any(Array),
          key: "implement",
          title: "구현",
          access: "write",
          skills: ["anthropics-skills-frontend-design"],
        },
      ],
      at: 0,
      flow: [],
      workDir: "/work",
      read: [],
    });
    vi.advanceTimersByTime(AI_STEP_MS - 1);
    expect(a().ai!.step).toBe(0);
    vi.advanceTimersByTime(1);
    expect(a().ai!.step).toBe(1);
    vi.advanceTimersByTime(AI_STEP_MS * 2);
    expect(a().ai).toMatchObject({ phase: "ask", step: 2, ask: { q: "파일을 고쳐도 될까요?", d: "버그 고치기" } });
    vi.advanceTimersByTime(AI_STEP_MS * 10); // 묻는 동안은 멈춘다
    expect(a().ai!.step).toBe(2);
  });

  it("한 번 두드림 = 예: 이어서 끝까지 가고 다시 묻지 않는다", async () => {
    await toAsk();
    tap("tap1");
    expect(a().ai!.phase).toBe("run");
    vi.advanceTimersByTime(AI_STEP_MS * 4);
    expect(a().ai).toMatchObject({ phase: "done", step: 6 });
    vi.advanceTimersByTime(AI_STEP_MS * 5);
    expect(a().ai!.step).toBe(6);
  });

  it("묻는 중 두 번 두드림 = 아니오: 멈추고 모드는 그대로", async () => {
    await toAsk();
    tap("tap");
    expect(a().ai).toMatchObject({ phase: "halt" });
    expect(a().ai!.ask).toBeUndefined();
    expect(a().mode).toBe("ai");
    vi.advanceTimersByTime(AI_STEP_MS * 5);
    expect(a().ai!.step).toBe(2);
  });

  it("도는 중 두 번 두드림은 아무 일도 없다. 작업이 없으면 모드를 바꾼다", async () => {
    await r.api.startAi(0, "일");
    tap("tap");
    expect(a().mode).toBe("ai");
    expect(a().ai!.phase).toBe("run");
    await r.api.stopAi(0);
    expect(a().ai!.phase).toBe("halt");
    tap("tap"); // 멈춘 뒤는 모드 전환
    expect(a().mode).toBe("window");
    expect(a().ai).toBeUndefined();
    tap("tap");
    expect(a().mode).toBe("ai");
  });

  it("다른 큐브의 두드림은 이 큐브에 닿지 않는다. 패드 밖이면 두드림도 듣지 않는다", async () => {
    await toAsk();
    r.pad.send("tap1", { id: B });
    expect(a().ai!.phase).toBe("ask");
    r.pad.send("cube", { id: A, xy: null });
    tap("tap3");
    expect(a().effortEdit).toBeUndefined();
  });
});

describe("생각 세기", () => {
  it("세 번 두드림이 고치기를 켜고 끄며, 4000 ms 뒤 저절로 꺼진다", () => {
    tap("tap3");
    expect(a().effortEdit).toBe(true);
    tap("tap3");
    expect(a().effortEdit).toBeUndefined();
    tap("tap3");
    vi.advanceTimersByTime(EFFORT_EDIT_MS - 1);
    expect(a().effortEdit).toBe(true);
    vi.advanceTimersByTime(1);
    expect(a().effortEdit).toBeUndefined();
  });

  it("세기를 바꿀 때마다 4000 ms를 다시 센다", () => {
    tap("tap3");
    vi.advanceTimersByTime(3000);
    dial(1);
    expect(a().effort).toBe(2);
    vi.advanceTimersByTime(EFFORT_EDIT_MS - 1);
    expect(a().effortEdit).toBe(true);
    vi.advanceTimersByTime(1);
    expect(a().effortEdit).toBeUndefined();
  });

  it("다이얼 0에서 벗어날 때 한 단계, 같은 단계 되풀이는 세지 않고 고르기는 열리지 않는다", () => {
    tap("tap3");
    dial(1);
    expect(a().effort).toBe(2);
    dial(1);
    dial(1);
    dial(0);
    dial(-2);
    expect(a().effort).toBe(1);
    dial(-2);
    dial(0);
    dial(-1);
    expect(a().effort).toBe(0);
    dial(0);
    dial(-1);
    expect(a().effort).toBe(0); // 아래 끝
    expect(r.store.get().picker).toBeNull();
  });

  it("고치지 않을 때는 다이얼이 고르기를 연다", () => {
    dial(1);
    expect(r.store.get().picker?.kind).toBe("usage");
    expect(a().effort).toBe(1);
  });

  it("윗면에 막대가 effort + 1개 보인다", () => {
    tap("tap3");
    const rows = () => ledOf().glyph as string[];
    expect(ledOf()).toMatchObject({ color: "#FFDC00", blink: false });
    expect(rows()).toHaveLength(8);
    const bars = (g: string[]) => [0, 3, 6].filter((c) => g.some((row) => row[c] === "#")).length;
    expect(bars(rows())).toBe(2);
    dial(1);
    expect(bars(rows())).toBe(3);
    dial(0);
    dial(-2);
    dial(0);
    dial(-2);
    expect(bars(rows())).toBe(1);
    tap("tap3");
    expect(ledOf().glyph).toBe("1"); // 끄면 원래 숫자
  });
});

describe("다이얼과 작업", () => {
  it("일하는 중에는 다이얼을 무시한다(고르기가 열리지 않는다)", async () => {
    r.store.change((s) => void s.cubes[0]!.settings.push({ usage: "u1", stage: "plan" }));
    await r.api.startAi(0, "일");
    dial(1);
    expect(r.store.get().picker).toBeNull();
    dial(0);
    await r.api.stopAi(0);
    dial(1);
    expect(r.store.get().picker?.slot).toBe(0);
  });
});

describe("지우기", () => {
  beforeEach(async () => {
    await r.api.startAi(0, "일");
    tap("tap3");
  });
  const cleared = () => {
    expect(a().ai).toBeUndefined();
    expect(a().effortEdit).toBeUndefined();
    vi.advanceTimersByTime(AI_STEP_MS * 10);
    expect(a().ai).toBeUndefined();
  };

  it("패드에서 빼면", () => {
    r.pad.send("cube", { id: A, xy: null });
    cleared();
  });

  it("연결이 끊기면", () => {
    r.pad.send("sync", { cubes: [{ id: A, xy: [40, 60], link: "down", battPct: 80 }] });
    cleared();
  });

  it("창 모드로 가면", async () => {
    await r.api.setMode(0, "window");
    cleared();
  });

  it("등록을 풀면(남은 타이머가 없다)", async () => {
    await r.api.unregisterCube(0);
    vi.advanceTimersByTime(AI_STEP_MS * 10);
    expect(r.store.get().cubes.some((c) => c.mac4 === A)).toBe(false);
  });
});

describe("지금 줄(실행기 없이도)", () => {
  it("끝난 작업은 지금 줄이 작업의 줄과 달라지면 지우고, 도는 작업은 그대로 간다", async () => {
    r.store.change((s) => void s.cubes[0]!.settings.push({ usage: "u1", stage: "plan" }));
    await r.api.startAi(0, "일");
    r.store.change((s) => void (s.cubes[0]!.current = 1));
    expect(a().ai!.phase).toBe("run");
    r.store.change((s) => void (s.cubes[0]!.current = 0));
    await r.api.stopAi(0);
    r.store.change((s) => void (s.cubes[0]!.effort = 2));
    expect(a().ai!.phase).toBe("halt");
    r.store.change((s) => void (s.cubes[0]!.current = 1));
    expect(a().ai).toBeUndefined();
    expect(a().mode).toBe("ai");
  });
});

describe("윗면 표시", () => {
  it("묻는 중에는 물음표가 깜빡이고 답하면 숫자로 돌아온다", async () => {
    await toAsk();
    expect(ledOf()).toMatchObject({
      glyph: CHECK_OR_CROSS,
      color: expect.stringMatching(/^#(FFDC00|736300)$/),
      blink: false,
    });
    tap("tap1");
    expect(ledOf()).toMatchObject({ glyph: "1", blink: false });
  });

  it("묻는 중에는 ✓와 ✗가 2.4초마다 바뀌고 그 사이 두드리는 박자로 진해진다", async () => {
    await toAsk();
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      seen.push(JSON.stringify(ledOf().glyph) + ledOf().color);
      vi.advanceTimersByTime(400);
    }
    expect(new Set(seen.map((x) => x.split("#").slice(-1)[0])).size).toBe(2); // 진함 · 흐림 두 색
    expect(new Set(seen.map((x) => x.slice(0, -7))).size).toBe(2); // ✓ · ✗ 두 도안
    const bright = seen.filter((x) => x.endsWith("FFDC00")).length;
    expect(bright).toBe(3); // ✓ 한 번 + ✗ 두 번
  });

  it("아니오 뒤 회색 ✗가 3초 보이고 평소 번호로 돌아온다", async () => {
    await toAsk();
    tap("tap");
    expect(ledOf()).toMatchObject({ color: "#BEC3CD", blink: false });
    vi.advanceTimersByTime(2900);
    expect(ledOf()).toMatchObject({ color: "#BEC3CD" });
    vi.advanceTimersByTime(200);
    expect(ledOf()).toMatchObject({ glyph: "1", color: "#FFDC00", blink: false });
  });

  it("끝나면 초록 ✓가 3초 보이고 평소 번호로 돌아온다", async () => {
    await toAsk();
    tap("tap1");
    for (let i = 0; i < 30 && a().ai!.phase !== "done"; i++) vi.advanceTimersByTime(AI_STEP_MS); // 끝나는 순간까지만
    expect(a().ai!.phase).toBe("done");
    expect(a().ai!.endedAt).toEqual(expect.any(Number));
    expect(ledOf()).toMatchObject({ color: "#28D26E", blink: false });
    vi.advanceTimersByTime(3100);
    expect(ledOf()).toMatchObject({ glyph: "1", color: "#FFDC00" });
  });

  it("고치는 중이 묻는 중보다 앞선다", async () => {
    await r.api.startAi(0, "일");
    tap("tap3");
    expect(Array.isArray(ledOf().glyph)).toBe(true);
  });

  it("실패하면 에러를 켜고 바뀔 때만 보낸다. 다시 시키면 끈다", async () => {
    await r.api.startAi(0, "일");
    expect(errors()).toEqual([]);
    r.store.change((s) => failAi(s.cubes[0]!));
    expect(errors()).toEqual([{ cubeId: A, on: true }]);
    r.store.change((s) => void (s.cubes[0]!.ai!.step = 1)); // 다른 변경은 다시 보내지 않는다
    expect(errors()).toHaveLength(1);
    await r.api.startAi(0, "다시");
    expect(errors()).toEqual([
      { cubeId: A, on: true },
      { cubeId: A, on: false },
    ]);
  });
});

describe("화면 API", () => {
  it("규칙에 맞지 않으면 이유와 함께 거절한다", async () => {
    await expect(r.api.startAi(1, "일")).rejects.toThrow("AI 모드"); // 창 모드
    r.store.change((s) => void (s.cubes[0]!.settings = []));
    await expect(r.api.startAi(0, "일")).rejects.toThrow("프리셋");
    await expect(r.api.startAi(9 as 0, "일")).rejects.toThrow("슬롯 9에 큐브 없음");
    await expect(r.api.answerAi(0, true)).rejects.toThrow("묻고 있지");
  });

  it("answerAi는 두드림과 같다", async () => {
    await toAsk();
    await r.api.answerAi(0, false);
    expect(a().ai!.phase).toBe("halt");
  });
});

describe("저장", () => {
  it("생각 세기는 저장하고 AI 작업은 저장하지 않는다. 옛 파일은 보통(1)이다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cs-ai-"));
    const st = createStore();
    seedDev(st);
    attachPersist(st, dir);
    st.change((s) => {
      s.cubes[0]!.effort = 2;
      s.cubes[0]!.mode = "ai";
      s.cubes[0]!.ai = {
        phase: "run",
        task: "일",
        step: 1,
        usage: "u1",
        stage: "all",
        name: "웹 앱 개발",
        frame: "dev",
        frameVersion: 1,
        stages: [],
        at: 0,
        flow: [],
        workDir: "/w",
        read: [],
      };
      s.cubes[0]!.effortEdit = true;
    });
    const file = join(dir, DATA_FILE);
    const saved = JSON.parse(readFileSync(file, "utf8")) as Persisted;
    expect(saved.cubes[0]!.effort).toBe(2);
    expect(JSON.stringify(saved)).not.toContain("effortEdit");
    expect(JSON.stringify(saved)).not.toContain('"ai":');
    const back = createStore();
    attachPersist(back, dir);
    expect(back.get().cubes[0]).toMatchObject({ effort: 2 });
    expect(back.get().cubes[0]!.ai).toBeUndefined();

    for (const x of saved.cubes) delete x.effort;
    writeFileSync(file, JSON.stringify(saved));
    const old = createStore();
    attachPersist(old, dir);
    expect(old.get().cubes.map((c) => c.effort)).toEqual(saved.cubes.map(() => 1));
  });
});

describe("대화 이어 시작과 대화 API", () => {
  // 큐브 A · B를 AI 모드로. 기록 보관소를 밖에서 쥔다
  async function twoCubes(question?: () => Promise<string>) {
    const archive = createRunArchive();
    const x = await rig({}, { archive, question });
    x.store.change((s) => {
      for (const c of s.cubes.slice(0, 2)) {
        c.mode = "ai";
        c.settings = [{ usage: "u1", stage: "plan" }];
        c.current = 0;
      }
    });
    return { ...x, archive };
  }
  const finish = (x: Awaited<ReturnType<typeof twoCubes>>, slot: number, result: string) => {
    const id = x.store.get().cubes[slot]!.ai!.id!;
    x.archive.stageResult(id, 0, result);
    x.store.change((s) => {
      s.cubes[slot]!.ai!.phase = "done";
    });
    return id;
  };

  it("끝난 대화에서 다시 시키면 같은 대화 번호와 앞 내용으로 시작한다", async () => {
    const x = await twoCubes();
    await x.api.startAi(0, "첫 요청");
    const first = finish(x, 0, "첫 결과");
    await x.api.startAi(0, "이어서");
    const ai = x.store.get().cubes[0]!.ai!;
    expect(ai.id).not.toBe(first);
    expect(ai.conversation).toBe(first);
    expect(ai.context).toContain("첫 요청");
    expect(x.store.get().cubes[0]!.conversation).toBe(first);
    expect((await x.api.getAiConversation(first)).runs.map((run) => run.id)).toEqual([first, ai.id]);
    expect((await x.api.getAiConversation(first)).runs[0]!.task).toBe("첫 요청");
  });

  it("보낸 때 보던 대화와 큐브가 보는 대화가 다르면 시작 · 줄 세우기를 거절한다", async () => {
    const x = await twoCubes();
    await x.api.startAi(0, "대화 A");
    const a = finish(x, 0, "A 결과");
    await x.api.openAiConversation(0, null);
    await x.api.startAi(0, "대화 B");
    const b = finish(x, 0, "B 결과");
    await expect(x.api.startAi(0, "A에 이어서", undefined, undefined, a)).rejects.toThrow("보던 대화가 바뀌었어요");
    await expect(x.api.startAi(0, "새 대화로", undefined, undefined, null)).rejects.toThrow("보던 대화가 바뀌었어요");
    expect((await x.api.getAiConversation(b)).runs.map((r) => r.task)).toEqual(["대화 B"]);
    // pipe는 빈 인자를 null로 보낸다
    await x.api.startAi(0, "B에 이어서", null as never, null as never, b);
    expect(x.store.get().cubes[0]!.ai).toMatchObject({ task: "B에 이어서", conversation: b });
    await expect(x.api.queueAi(0, "A 줄", undefined, a)).rejects.toThrow("보던 대화가 바뀌었어요");
    await x.api.queueAi(0, "B 줄", null as never, b);
    expect(x.store.get().cubes[0]!.queue?.map((q) => q.text)).toEqual(["B 줄"]);
  });

  it("작업 기록에 시킬 때의 범위 이름을 남긴다", async () => {
    const x = await twoCubes();
    await x.api.startAi(0, "기획만 시킨 요청");
    const id = x.store.get().cubes[0]!.ai!.id!;
    expect(x.archive.get(id).range).toBe("기획만");
  });

  it("앞 기록을 읽지 못해도 앞 내용 없이 시작한다", async () => {
    const x = await twoCubes();
    await x.api.startAi(0, "첫 요청");
    const first = finish(x, 0, "첫 결과");
    vi.spyOn(x.archive, "contextFor").mockImplementation(() => {
      throw new Error("파일 없음");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await x.api.startAi(0, "이어서");
    expect(x.store.get().cubes[0]!.ai).toMatchObject({ conversation: first });
    expect(x.store.get().cubes[0]!.ai!.context).toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  it("새 대화에서 시키면 작업 id가 대화 번호가 된다", async () => {
    const x = await twoCubes();
    await x.api.startAi(0, "새 요청");
    const ai = x.store.get().cubes[0]!.ai!;
    expect(x.store.get().cubes[0]!.conversation).toBe(ai.id);
    expect(ai.context).toBeUndefined();
    finish(x, 0, "결과");
    await x.api.openAiConversation(0, null);
    expect(x.store.get().cubes[0]!.ai).toBeUndefined();
    await x.api.startAi(0, "또 새 요청");
    expect(x.store.get().cubes[0]!.conversation).toBe(x.store.get().cubes[0]!.ai!.id);
    expect(x.store.get().cubes[0]!.conversation).not.toBe(ai.id);
  });

  it("다른 큐브가 진행 중인 대화는 시작을 거절한다", async () => {
    const x = await twoCubes();
    await x.api.startAi(0, "첫 요청");
    const first = finish(x, 0, "결과");
    await x.api.openAiConversation(1, first);
    await x.api.startAi(0, "이어서"); // A가 진행 중
    await expect(x.api.startAi(1, "나도")).rejects.toThrow("이 대화는 큐브 A가 진행 중이에요");
    expect(x.store.get().cubes[1]!.ai).toBeUndefined();
  });

  it("진행 중인 대화 삭제는 거절하고 끝난 대화 삭제는 보던 큐브를 새 대화로 돌린다", async () => {
    const x = await twoCubes();
    await x.api.startAi(0, "지울 요청");
    const id = x.store.get().cubes[0]!.ai!.id!;
    await x.api.openAiConversation(1, id);
    await expect(x.api.deleteAiConversation(id)).rejects.toThrow("진행 중");
    expect((await x.api.listAiConversations("", 0)).items.map((i) => i.id)).toEqual([id]);
    finish(x, 0, "결과");
    await x.api.deleteAiConversation(id);
    for (const c of x.store.get().cubes.slice(0, 2)) {
      expect(c.conversation).toBeNull();
      expect(c.ai).toBeUndefined();
    }
    // 다음 변경에서 관찰이 지운 기록을 되살리지 않는다
    x.store.change((s) => {
      s.cubes[0]!.effort = 2;
    });
    expect((await x.api.listAiConversations("", 0)).items).toEqual([]);
    await expect(x.api.getAiConversation(id)).rejects.toThrow();
  });

  it("지난 대화를 열고 /btw로 물으면 그 대화의 마지막 작업 기록에 답이 붙는다", async () => {
    const x = await twoCubes(async () => "답이에요");
    await x.api.startAi(0, "첫 요청");
    const first = finish(x, 0, "결과");
    await x.api.openAiConversation(1, first); // B는 c.ai가 없는 상태(재시작 뒤와 같다)
    expect(x.store.get().cubes[1]!.ai).toBeUndefined();
    await x.api.askAi(1, first, "왜 그랬어?");
    await vi.waitFor(async () =>
      expect((await x.api.getAiConversation(first)).runs[0]!.questions[0]?.answer).toBe("답이에요"),
    );
  });

  it("작업 폴더를 모르는 옛 기록에는 /btw로 묻지 않는다", async () => {
    const question = vi.fn(async () => "답");
    const x = await twoCubes(question);
    const id = "00000000-0000-0000-0000-000000000001";
    x.archive.restore({
      id,
      conversation: id,
      slot: 1,
      cube: "B",
      mac4: "0000",
      started: 1,
      name: "옛 프리셋",
      task: "옛 요청",
      at: 0,
      phase: "done",
      stages: [{ title: "기획" }],
      attachmentNames: [],
      questions: [],
    });
    await x.api.openAiConversation(1, id);
    await expect(x.api.askAi(1, id, "왜?")).rejects.toThrow("이 기록은 파일 위치를 몰라요");
    expect(x.archive.get(id).questions).toEqual([]);
    expect(question).not.toHaveBeenCalled();
  });

  it("다른 대화의 작업으로는 물을 수 없다", async () => {
    const x = await twoCubes();
    await x.api.startAi(0, "첫 요청");
    const first = finish(x, 0, "결과");
    await x.api.startAi(1, "다른 대화");
    const other = finish(x, 1, "결과");
    await x.api.openAiConversation(1, first);
    await expect(x.api.askAi(1, other, "질문")).rejects.toThrow();
    await x.api.openAiConversation(0, null);
    await expect(x.api.askAi(0, first, "질문")).rejects.toThrow();
  });

  it("일하는 큐브는 대화를 열어도 보던 대화를 바꾸지 않는다", async () => {
    const x = await twoCubes();
    await x.api.startAi(0, "첫 요청");
    const mine = x.store.get().cubes[0]!.conversation;
    await x.api.openAiConversation(0, "다른 번호");
    expect(x.store.get().cubes[0]!.conversation).toBe(mine);
    expect(x.store.get().cubes[0]!.ai?.phase).toBe("run");
  });
});
