import { expect, it } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

// 가짜 API의 AI 작업은 core와 같은 규칙(protocol ai.ts)이다. 걸음은 없으니 시작 · 멈춤 · 답만 본다
const cubeB = (t: ReturnType<typeof createFakeApi>) => t.api.getSnapshot().then((s) => s.cubes[1]!);

it("패드 위 AI 모드 큐브에서 시작하고 멈춘다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "버그 고치기");
  expect((await cubeB(t)).ai).toEqual({
    phase: "run",
    task: "버그 고치기",
    step: 0,
    usage: "u1",
    stage: "plan",
    name: "웹 앱 개발",
    frame: "dev",
    frameVersion: 1,
    stages: [{ key: "plan", title: "기획", access: "read", skills: [] }],
    at: 0,
    flow: [],
    workDir: "/Users/me/cube-space",
  });
  await expect(t.api.startAi(1, "또")).rejects.toThrow("이미 일하는 중이에요");
  await t.api.stopAi(1);
  expect((await cubeB(t)).ai?.phase).toBe("halt");
});

it("창 모드 · 패드 밖 · 연결 끊김 큐브는 이유와 함께 거절한다", async () => {
  const t = createFakeApi();
  await expect(t.api.startAi(0, "일")).rejects.toThrow("AI 모드에서만");
  await expect(t.api.startAi(5, "일")).rejects.toThrow("패드 위에");
  await expect(t.api.startAi(9 as 0, "일")).rejects.toThrow("슬롯 9에 큐브 없음");
  // 패드가 PC와 끊겨도 큐브 B의 자리 · 연결은 남아 있다
  const usb = createFakeApi(FIXTURES.usb);
  await expect(usb.api.startAi(1, "일")).rejects.toThrow("패드가 연결돼 있지 않아요");
  expect((await cubeB(usb)).ai).toBeUndefined();
});

it("core와 같은 차례로 빈 글 · 계정 · 작업 폴더를 거절한다", async () => {
  await expect(createFakeApi().api.startAi(1, "  ")).rejects.toThrow("할 일을 적어 주세요");
  await expect(createFakeApi(FIXTURES.noCodex).api.startAi(1, "일")).rejects.toThrow("이 PC에 Codex가 없어요");
  await expect(createFakeApi(FIXTURES.noAccount).api.startAi(1, "일")).rejects.toThrow("ChatGPT 계정을 연결해 주세요");
  await expect(createFakeApi(FIXTURES.waitAccount).api.startAi(1, "일")).rejects.toThrow(
    "ChatGPT 계정을 연결해 주세요",
  );
  const t = createFakeApi();
  await t.api.setPrefs({ workDir: "" });
  await expect(t.api.startAi(1, "일")).rejects.toThrow("작업 폴더를 골라 주세요");
  expect((await cubeB(t)).ai).toBeUndefined();
});

it("답은 묻는 중일 때만 받는다", async () => {
  const t = createFakeApi();
  await expect(t.api.answerAi(1, true)).rejects.toThrow("묻고 있지");
  t.push(structuredClone(FIXTURES.ask!));
  await t.api.answerAi(1, false);
  expect((await cubeB(t)).ai?.phase).toBe("halt");
});
