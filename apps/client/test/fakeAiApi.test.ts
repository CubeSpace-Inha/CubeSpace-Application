import { expect, it } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";

// 가짜 API의 AI 작업은 core와 같은 규칙(protocol ai.ts)이다. 걸음은 없으니 시작 · 멈춤 · 답만 본다
const cubeB = (t: ReturnType<typeof createFakeApi>) => t.api.getSnapshot().then((s) => s.cubes[1]!);

it("패드 위 AI 모드 큐브에서 시작하고 멈춘다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "버그 고치기");
  expect((await cubeB(t)).ai).toEqual({ phase: "run", task: "버그 고치기", step: 0 });
  await t.api.stopAi(1);
  expect((await cubeB(t)).ai?.phase).toBe("halt");
});

it("창 모드 · 패드 밖 · 연결 끊김 큐브는 이유와 함께 거절한다", async () => {
  const t = createFakeApi();
  await expect(t.api.startAi(0, "일")).rejects.toThrow("AI 모드에서만");
  await expect(t.api.startAi(5, "일")).rejects.toThrow("패드 위에");
  await expect(t.api.startAi(9 as 0, "일")).rejects.toThrow("슬롯 9에 큐브 없음");
});

it("답은 묻는 중일 때만 받는다", async () => {
  const t = createFakeApi();
  await expect(t.api.answerAi(1, true)).rejects.toThrow("묻고 있지");
  const s = structuredClone(await t.api.getSnapshot());
  s.cubes[1]!.ai = { phase: "ask", task: "t", step: 2, ask: { q: "q", d: "t" } };
  t.push(s);
  await t.api.answerAi(1, false);
  expect((await cubeB(t)).ai?.phase).toBe("halt");
});
