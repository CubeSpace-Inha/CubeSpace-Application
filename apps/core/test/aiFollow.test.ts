import { AI_QUEUE_HELD, createRunArchive, failAi, type AiQueued, type AiRun, type Slot } from "@cubespace/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAiFollow } from "../src/aiFollow";
import { rig } from "./rig";

// 끝난 작업 뒤의 대기열 · 추천. 실제 store · api · 기록(메모리)으로 본다
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const file = (name: string) => ({ name, base64: "b25l" });
const flush = () => vi.advanceTimersByTimeAsync(0);

async function setup(suggest?: (ai: AiRun, earlier: string[]) => Promise<string[]>) {
  const archive = createRunArchive();
  const r = await rig({}, { archive });
  r.store.change((s) => {
    const c = s.cubes[0]!;
    c.mode = "ai";
    c.settings = [{ usage: "u1", stage: "plan" }];
    c.current = 0;
  });
  const start = vi.fn((slot: Slot, item: AiQueued) => r.api.sendQueuedAi(slot, item.id));
  createAiFollow({ store: r.store, archive, start, suggest });
  const a = () => r.store.get().cubes[0]!;
  const finish = async () => {
    r.store.change((s) => void (s.cubes[0]!.ai!.phase = "done"));
    await flush();
  };
  return { ...r, archive, start, a, finish };
}

describe("대기열", () => {
  it("끝나면 대기열 첫 줄로 다음 작업을 시작한다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    const first = x.a().ai!.id!;
    await x.api.queueAi(0, "둘째", [file("a.txt")]);
    await x.api.queueAi(0, "셋째", [file("b.txt")]);
    expect(x.a().queue).toHaveLength(2);
    await x.finish();
    expect(x.a().ai).toMatchObject({ task: "둘째", attachmentNames: ["a.txt"], conversation: first });
    expect(x.a().queue?.map((q) => q.text)).toEqual(["셋째"]);
    await x.finish();
    expect(x.a().ai).toMatchObject({ task: "셋째", attachmentNames: ["b.txt"], conversation: first });
    expect(x.a().queue).toBeUndefined();
    expect(x.start).toHaveBeenCalledTimes(2);
  });

  it("자동 시작과 지금 보내기가 겹쳐도 한 번만 시작한다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    const first = x.a().ai!.id!;
    await x.api.queueAi(0, "둘째");
    const id = x.a().queue![0]!.id;
    x.store.change((s) => void (s.cubes[0]!.ai!.phase = "done"));
    await x.api.sendQueuedAi(0, id); // 자동 시작보다 먼저 사용자가 누른다
    await flush();
    expect((await x.api.getAiConversation(first)).runs.map((run) => run.task)).toEqual(["첫 요청", "둘째"]);
    expect(x.a().queue).toBeUndefined();
    await expect(x.api.sendQueuedAi(0, id)).rejects.toThrow();
  });

  it("다른 대화의 대기열 줄은 시작하지 않는다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    x.store.change((s) => void (s.cubes[0]!.queue = [{ id: "q1", conversation: "other", text: "남의 대화" }]));
    await x.finish();
    expect(x.a().ai).toMatchObject({ task: "첫 요청", phase: "done" });
    expect(x.a().queue).toHaveLength(1);
    expect(x.start).not.toHaveBeenCalled();
  });

  it("멈춤 · 실패 · 승인 거절로 끝나면 대기열을 보내지 않는다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    await x.api.queueAi(0, "기다리는 요청");
    await x.api.stopAi(0);
    await flush();
    expect(x.a().ai!.phase).toBe("halt");

    await x.api.startAi(0, "둘째 요청");
    x.store.change((s) => failAi(s.cubes[0]!));
    await flush();
    expect(x.a().ai!.phase).toBe("fail");

    await x.api.startAi(0, "셋째 요청");
    x.store.change((s) => {
      s.cubes[0]!.ai!.phase = "ask";
      s.cubes[0]!.ai!.ask = { q: "고쳐도 될까요?", d: "" };
    });
    await x.api.answerAi(0, false);
    await flush();
    expect(x.a().ai).toMatchObject({ task: "셋째 요청", phase: "halt" });
    expect(x.a().queue?.map((q) => q.text)).toEqual(["기다리는 요청"]);
    expect(x.start).not.toHaveBeenCalled();
  });

  it("시작이 거절되면 그 줄에 이유를 남기고 다시 시도하지 않는다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    await x.api.queueAi(0, "둘째");
    x.store.change((s) => void (s.account = { state: "off", plan: null }));
    await x.finish();
    expect(x.a().ai!.phase).toBe("done");
    expect(x.a().queue![0]).toMatchObject({ text: "둘째", note: "ChatGPT 계정을 연결해 주세요" });
    x.store.change((s) => void (s.cubes[0]!.battPct = 50)); // 다른 변경으로는 다시 시도하지 않는다
    await flush();
    expect(x.start).toHaveBeenCalledTimes(1);
  });

  it("거절된 줄은 다음 작업이 끝나도 자동으로 보내지 않는다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    await x.api.queueAi(0, "둘째");
    x.store.change((s) => void (s.account = { state: "off", plan: null }));
    await x.finish();
    x.store.change((s) => void (s.account = { state: "on", plan: "plus" }));
    await x.api.startAi(0, "직접 시킨 요청");
    await x.finish();
    expect(x.a().ai).toMatchObject({ task: "직접 시킨 요청", phase: "done" });
    expect(x.a().queue?.map((q) => q.text)).toEqual(["둘째"]);
    expect(x.start).toHaveBeenCalledTimes(1);
  });

  it("거절된 첫 줄을 뒤의 줄이 앞질러 자동으로 시작하지 않는다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    await x.api.queueAi(0, "둘째");
    await x.api.queueAi(0, "셋째");
    x.store.change((s) => void (s.account = { state: "off", plan: null }));
    await x.finish();
    x.store.change((s) => void (s.account = { state: "on", plan: "plus" }));
    await x.api.startAi(0, "직접 시킨 요청");
    await x.finish();
    expect(x.a().ai).toMatchObject({ task: "직접 시킨 요청", phase: "done" });
    expect(x.a().queue?.map((q) => q.text)).toEqual(["둘째", "셋째"]);
    expect(x.start).toHaveBeenCalledTimes(1);
  });

  it("멈춰서 남은 줄은 다음 작업이 끝나도 보내지 않고 지금 보내기로만 간다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    await x.api.queueAi(0, "기다리는 요청");
    await x.api.stopAi(0);
    await flush();
    expect(x.a().queue![0]).toMatchObject({ text: "기다리는 요청", note: AI_QUEUE_HELD });
    await x.api.startAi(0, "새 요청");
    await x.finish();
    expect(x.a().ai).toMatchObject({ task: "새 요청", phase: "done" });
    expect(x.start).not.toHaveBeenCalled();
    await x.api.sendQueuedAi(0, x.a().queue![0]!.id);
    expect(x.a().ai).toMatchObject({ task: "기다리는 요청", phase: "run" });
    expect(x.a().queue).toBeUndefined();
  });

  it("기다리는 줄의 첨부는 스냅샷에 싣지 않고 꺼낼 때 돌려준다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    await x.api.queueAi(0, "둘째", [file("a.txt")]);
    const line = x.a().queue![0]!;
    expect(line.files).toEqual([{ name: "a.txt", size: 3 }]);
    expect(JSON.stringify(x.store.get())).not.toContain("b25l");
    expect(await x.api.unqueueAi(0, line.id)).toEqual([file("a.txt")]);
    expect(x.a().queue).toBeUndefined();
    await x.api.queueAi(0, "셋째");
    expect(await x.api.unqueueAi(0, x.a().queue![0]!.id)).toEqual([]);
  });

  it("지운 대화의 대기열 줄도 함께 지운다", async () => {
    const x = await setup();
    await x.api.startAi(0, "첫 요청");
    const first = x.a().ai!.id!;
    await x.api.queueAi(0, "둘째");
    x.store.change((s) => {
      s.cubes[0]!.ai!.phase = "done";
      s.cubes[0]!.queue!.push({ id: "q8", conversation: "keep", text: "남길 줄" });
      s.cubes[1]!.queue = [{ id: "q9", conversation: first, text: "다른 큐브의 같은 대화 줄" }];
    });
    await x.api.deleteAiConversation(first);
    expect(x.a().queue?.map((q) => q.id)).toEqual(["q8"]);
    expect(x.store.get().cubes[1]!.queue).toBeUndefined();
  });
});

describe("다음 할 일 추천", () => {
  it("대기열이 없으면 추천을 받아 그 작업에 붙인다", async () => {
    const suggest = vi.fn(async () => ["테스트 더 쓰기", "바뀐 파일 검토하기"]);
    const x = await setup(suggest);
    await x.api.startAi(0, "첫 요청");
    const id = x.a().ai!.id!;
    await x.finish();
    expect(x.a().ai!.suggestions).toEqual(["테스트 더 쓰기", "바뀐 파일 검토하기"]);
    expect(x.archive.get(id).suggestions).toEqual(["테스트 더 쓰기", "바뀐 파일 검토하기"]);
    expect(suggest).toHaveBeenCalledTimes(1);
  });

  it("추천이 오기 전에 다음 작업이 시작되면 늦은 추천을 버린다", async () => {
    let reply!: (v: string[]) => void;
    const x = await setup(() => new Promise<string[]>((r) => (reply = r)));
    await x.api.startAi(0, "첫 요청");
    const first = x.a().ai!.id!;
    await x.finish();
    expect(x.a().ai!.suggestions).toBe("wait");
    await x.api.startAi(0, "둘째 요청");
    reply(["늦은 추천", "더 늦은 추천"]);
    await flush();
    expect(x.a().ai!.id).not.toBe(first);
    expect(x.a().ai!.suggestions).toBeUndefined();
    expect(x.archive.get(first).suggestions).toBeUndefined();
  });

  it("다른 큐브가 같은 대화를 이어 시작하면 앞 작업의 늦은 추천을 버린다", async () => {
    let reply!: (v: string[]) => void;
    const x = await setup(() => new Promise<string[]>((r) => (reply = r)));
    x.store.change((s) => {
      const b = s.cubes[1]!;
      b.mode = "ai";
      b.settings = [{ usage: "u1", stage: "plan" }];
      b.current = 0;
      b.xy = [0.5, 0.5];
      b.link = "up";
    });
    await x.api.startAi(0, "첫 요청");
    const first = x.a().ai!.id!;
    await x.finish();
    expect(x.a().ai!.suggestions).toBe("wait");
    await x.api.openAiConversation(1, first);
    await x.api.startAi(1, "다른 큐브의 다음 요청");
    expect(x.store.get().cubes[1]!.ai!.conversation).toBe(first);
    reply(["늦은 추천", "더 늦은 추천"]);
    await flush();
    expect(x.a().ai!.suggestions).toBeUndefined();
    expect(x.archive.get(first).suggestions).toBeUndefined();
  });

  it("추천이 실패하면 추천 칸을 지운다", async () => {
    const x = await setup(() => Promise.reject(new Error("형식 오류")));
    await x.api.startAi(0, "첫 요청");
    await x.finish();
    expect(x.a().ai!.phase).toBe("done");
    expect(x.a().ai!.suggestions).toBeUndefined();
  });

  it("계정이 꺼져 있으면 추천을 묻지 않는다", async () => {
    const suggest = vi.fn(async () => ["가", "나"]);
    const x = await setup(suggest);
    await x.api.startAi(0, "첫 요청");
    x.store.change((s) => void (s.account = { state: "off", plan: null }));
    await x.finish();
    expect(suggest).not.toHaveBeenCalled();
    expect(x.a().ai!.suggestions).toBeUndefined();
  });
});

it("보는 대화가 없는 큐브는 그 큐브의 최근 대화를 본다", async () => {
  const archive = { latest: vi.fn((mac4: string) => (mac4 === "A2:F0" ? "conv-1" : null)), suggest: vi.fn() };
  const r = await rig();
  r.store.change((s) => void (s.cubes[1]!.conversation = "정한 대화"));
  createAiFollow({ store: r.store, archive, start: vi.fn() });
  r.store.change((s) => void (s.cubes[0]!.battPct = 70));
  await flush();
  const cubes = r.store.get().cubes;
  expect(cubes[0]!.conversation).toBe("conv-1");
  expect(cubes[1]!.conversation).toBe("정한 대화"); // 이미 정한 큐브는 그대로
  expect(cubes[2]!.conversation).toBeNull(); // 기록이 없으면 새 대화
});
