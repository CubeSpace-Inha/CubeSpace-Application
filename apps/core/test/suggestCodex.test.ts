import type { AiRun } from "@cubespace/protocol";
import { afterEach, expect, it, vi } from "vitest";
import { suggestCodex } from "../src/suggestCodex";
import { codexDouble } from "./codexDouble";

afterEach(() => vi.useRealTimers());

const ai = (over: Partial<AiRun> = {}): AiRun => ({
  id: "r1",
  phase: "done",
  task: "버튼 색 바꾸기",
  step: 0,
  usage: "u1",
  stage: "plan",
  name: "웹 앱 개발",
  frame: "dev",
  frameVersion: 1,
  stages: [{ key: "plan", title: "기획", access: "read", skills: [] }],
  at: 0,
  flow: [{ id: "e", kind: "end", text: "빨간 버튼으로 바꿨어요" }],
  read: [],
  workDir: "/work",
  runSettings: { model: "gpt-x", effort: "high" },
  ...over,
});

// 답을 알림으로 보내는 대역
const replying = (text: string) =>
  codexDouble({
    onCall(method, _params, d) {
      if (method === "thread/start") return { thread: { id: "side" } };
      if (method === "turn/start") {
        d.note("item/completed", { threadId: "side", item: { type: "agentMessage", phase: "final_answer", text } });
        d.note("turn/completed", { threadId: "side", turn: { status: "completed" } });
        return { turn: { id: "t" } };
      }
    },
  });

it("읽기 전용 · low로 묻고 2~3개만 받는다", async () => {
  const long = "가".repeat(61);
  const c = replying(JSON.stringify(["  테스트 더 쓰기 ", long, "", "바뀐 파일 검토하기", "문서 고치기", "넷째"]));
  expect(await suggestCodex(async () => c, ai(), ["앞 요청"])).toEqual([
    "테스트 더 쓰기",
    "바뀐 파일 검토하기",
    "문서 고치기",
  ]);
  expect(c.calls[0]?.params).toMatchObject({
    sandbox: "read-only",
    approvalPolicy: "never",
    ephemeral: true,
    cwd: "/work",
    model: "gpt-x",
  });
  expect(c.calls[1]?.params).toMatchObject({ effort: "low" });
  const text = JSON.stringify(c.calls[1]?.params);
  for (const term of ["버튼 색 바꾸기", "빨간 버튼으로 바꿨어요", "앞 요청"]) expect(text).toContain(term);
  expect(c.closed).toBe(true);
});

it("형식이 틀리거나 20초가 지나면 던진다", async () => {
  for (const bad of ["글만 왔어요", '{"a":1}', '["하나만"]', JSON.stringify(["가".repeat(61), "나".repeat(61), "ok"])])
    await expect(suggestCodex(async () => replying(bad), ai(), [])).rejects.toThrow();

  vi.useFakeTimers();
  const silent = codexDouble({
    onCall: (method) => (method === "thread/start" ? { thread: { id: "side" } } : { turn: { id: "t" } }),
  });
  const result = suggestCodex(async () => silent, ai(), []);
  const caught = expect(result).rejects.toThrow("시간이 지났어요");
  await vi.advanceTimersByTimeAsync(20_000);
  await caught;
  expect(silent.closed).toBe(true);
});

it("Codex 띄우기가 늦어도 20초 안에 던지고, 늦게 뜬 Codex는 닫는다", async () => {
  vi.useFakeTimers();
  const late = replying('["하나", "둘"]');
  let ready!: () => void;
  const opened = new Promise<void>((r) => (ready = r));
  const result = suggestCodex(() => opened.then(() => late), ai(), []);
  const caught = expect(result).rejects.toThrow("시간이 지났어요");
  await vi.advanceTimersByTimeAsync(20_000);
  await caught;
  ready();
  await vi.advanceTimersByTimeAsync(0);
  expect(late.closed).toBe(true);
  expect(late.calls).toEqual([]);
});
