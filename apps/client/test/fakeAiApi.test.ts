import { expect, it, vi } from "vitest";
import { AI_QUEUE_HELD, type DraftPlan, type UsageDraft } from "@cubespace/protocol";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { fakeShell } from "../src/renderer/dev/fakeShell";

// 가짜 API의 AI 작업은 core와 같은 규칙(protocol ai.ts)이다. 걸음은 없으니 시작 · 멈춤 · 답만 본다
const cubeB = (t: ReturnType<typeof createFakeApi>) => t.api.getSnapshot().then((s) => s.cubes[1]!);

it("패드 위 AI 모드 큐브에서 시작하고 멈춘다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "버그 고치기");
  expect((await cubeB(t)).ai).toEqual({
    id: expect.any(String),
    phase: "run",
    task: "버그 고치기",
    step: 0,
    usage: "u1",
    stage: "plan",
    name: "웹 앱 개발",
    frame: "dev",
    frameVersion: 2,
    stages: [{ tasks: expect.any(Array), key: "plan", title: "기획", access: "read", skills: [] }],
    at: 0,
    flow: [],
    workDir: "/Users/me/cube-space",
    read: [],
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

it("다른 작업이나 단계에서 보낸 승인은 현재 질문을 허용하지 않는다", async () => {
  const s = structuredClone(FIXTURES.ask!);
  s.cubes[1]!.ai!.id = "new";
  const t = createFakeApi(s);
  for (const expected of [
    { runId: "old", at: 0, kind: "write" },
    { runId: "new", at: 1, kind: "write" },
    { runId: "new", at: 0, kind: "stage" },
  ] as const) {
    await expect(t.api.answerAi(1, true, expected)).rejects.toThrow("질문이 바뀌었어요");
    expect((await cubeB(t)).ai?.phase).toBe("ask");
  }
  await t.api.answerAi(1, true, { runId: "new", at: 0, kind: "write" });
  expect((await cubeB(t)).ai?.asked).toBe(true);
});

it("평가는 core와 같은 까닭으로 거절하고 보내면 rated를 붙인다", async () => {
  const skill = "anthropics-skills-frontend-design";
  const t = createFakeApi(FIXTURES.aiDone);
  await expect(t.api.sendFeedback(1, [])).rejects.toThrow("평가할 스킬을 골라 주세요");
  await expect(t.api.sendFeedback(1, [{ skill: "other", kind: "good" }])).rejects.toThrow("평가가 잘못됐어요");
  await t.api.sendFeedback(1, [{ skill, kind: "good" }]);
  expect((await cubeB(t)).ai?.rated).toBe(true);
  await expect(t.api.sendFeedback(1, [{ skill, kind: "good" }])).rejects.toThrow("이미 평가를 보냈어요");
  await expect(createFakeApi().api.sendFeedback(1, [{ skill, kind: "good" }])).rejects.toThrow(
    "끝난 작업에만 평가를 보낼 수 있어요",
  );
});

it("서버를 쓰지 않으면 평가를 거절하고, 사용 기록이 꺼져 있으면 동의 켜기를 거절한다", async () => {
  const off = createFakeApi({ ...FIXTURES.aiDone!, cloud: { on: false, share: false } });
  await expect(off.api.sendFeedback(1, [{ skill: "x", kind: "good" }])).rejects.toThrow("서버를 쓰지 않는 설정이에요");
  const t = createFakeApi();
  await t.api.setPrefs({ usageLog: false });
  await expect(t.api.setShare(true)).rejects.toThrow("사용 기록 모으기를 먼저 켜 주세요");
  await t.api.setPrefs({ usageLog: true });
  await t.api.setShare(true);
  expect((await t.api.getSnapshot()).cloud.share).toBe(true);
});

it("사용 기록 모으기를 끄면 동의도 끄고, 다시 켜도 동의는 꺼진 채다(core와 같다)", async () => {
  const t = createFakeApi();
  await t.api.setPrefs({ usageLog: true });
  await t.api.setShare(true);
  await t.api.setPrefs({ usageLog: false });
  expect((await t.api.getSnapshot()).cloud.share).toBe(false);
  await t.api.setPrefs({ usageLog: true });
  expect((await t.api.getSnapshot()).cloud.share).toBe(false);
});

it("서버를 쓰지 않으면 동의 켜기는 아무것도 바꾸지 않는다(core와 같다)", async () => {
  const off = createFakeApi({ ...FIXTURES.aiDone!, cloud: { on: false, share: false } });
  await off.api.setPrefs({ usageLog: true });
  await off.api.setShare(true);
  expect((await off.api.getSnapshot()).cloud.share).toBe(false);
});

it("초안 용도 글은 core처럼 앞뒤 공백을 떼고 500자에서 자른다", async () => {
  const { api } = createFakeApi();
  expect((await api.draftUsage("  블로그  ", "big")).purpose).toBe("블로그");
  expect((await api.draftUsage("가".repeat(600), "big")).purpose).toHaveLength(500);
});

it("모양이 틀린 plan은 저장하지 않고 옛 plan을 남긴다(core와 같다)", async () => {
  const t = createFakeApi();
  const u = (await t.api.getSnapshot()).usages[0]!;
  const draft: UsageDraft = { ...u, name: "plan 시험", plan: undefined };
  const save = async (d: UsageDraft, id?: string) => {
    const version = (await t.api.getSnapshot()).usages.find((x) => x.id === id)?.version;
    const result = await t.api.reviewUsage(d, id, version);
    expect(result.errors).toEqual([]);
    return t.api.saveUsage(d, id, result.token);
  };
  const bad = { id: "p", promptVersion: 1 } as unknown as DraftPlan;
  const id = await save({ ...draft, plan: bad });
  expect((await t.api.getSnapshot()).usages.find((x) => x.id === id)).not.toHaveProperty("plan");
  const plan = { id: "p", promptVersion: "v", hash: "h", extra: 1 } as DraftPlan;
  await save({ ...draft, plan }, id);
  expect((await t.api.getSnapshot()).usages.find((x) => x.id === id)?.plan).toEqual({
    id: "p",
    promptVersion: "v",
    hash: "h",
  });
  await save({ ...draft, plan: bad }, id);
  expect((await t.api.getSnapshot()).usages.find((x) => x.id === id)?.plan?.hash).toBe("h");
});

it("끝난 대화에서 다시 시키면 같은 대화 번호와 앞 내용으로 시작한다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "첫 요청");
  const first = (await cubeB(t)).ai!.id!;
  t.push({
    ...(await t.api.getSnapshot()),
    cubes: (await t.api.getSnapshot()).cubes.map((c) =>
      c.slot === 1 ? { ...c, ai: { ...c.ai!, phase: "done" as const } } : c,
    ),
  });
  await t.api.startAi(1, "이어서");
  const ai = (await cubeB(t)).ai!;
  expect(ai.conversation).toBe(first);
  expect(ai.context).toContain("첫 요청");
  expect((await t.api.getAiConversation(first)).runs).toHaveLength(2);
});

it("새 대화에서 시키면 작업 id가 대화 번호가 된다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "새 요청");
  const b = await cubeB(t);
  expect(b.conversation).toBe(b.ai!.id);
  expect(b.ai!.context).toBeUndefined();
});

const finish = async (t: ReturnType<typeof createFakeApi>) => {
  const s = structuredClone(await t.api.getSnapshot());
  s.cubes[1]!.ai!.phase = "done";
  t.push(s);
};

it("끝난 작업에 대기열이 없으면 추천 견본이 붙고 멈춤 · 실패에는 붙지 않는다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "첫 요청");
  await finish(t);
  expect((await cubeB(t)).ai!.suggestions).toEqual(["테스트 더 쓰기", "바뀐 파일 검토하기"]);
  const u = createFakeApi();
  await u.api.startAi(1, "첫 요청");
  await u.api.queueAi(1, "기다림");
  await u.api.stopAi(1);
  expect((await cubeB(u)).ai).toMatchObject({ phase: "halt" });
  expect((await cubeB(u)).ai!.suggestions).toBeUndefined();
  expect((await cubeB(u)).queue).toHaveLength(1);
});

it("끝나면 같은 대화의 대기열 첫 줄을 시작하고 거절되면 이유를 남긴다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "첫 요청");
  const first = (await cubeB(t)).ai!.id!;
  await t.api.queueAi(1, "둘째");
  await t.api.queueAi(1, "셋째");
  await finish(t);
  const b = await cubeB(t);
  expect(b.ai).toMatchObject({ task: "둘째", conversation: first });
  expect(b.ai!.suggestions).toBeUndefined();
  expect(b.queue!.map((q) => q.text)).toEqual(["셋째"]);

  const s = structuredClone(await t.api.getSnapshot());
  s.account = { state: "off", plan: null };
  s.cubes[1]!.ai!.phase = "done";
  t.push(s);
  const rejected = await cubeB(t);
  expect(rejected.ai!.task).toBe("둘째");
  expect(rejected.queue![0]).toMatchObject({ text: "셋째", note: "ChatGPT 계정을 연결해 주세요" });
});

it("거절되거나 멈춰서 남은 줄은 다음 작업이 끝나도 보내지 않는다(core와 같다)", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "첫 요청");
  await t.api.queueAi(1, "멈춰서 남을 줄");
  await t.api.stopAi(1);
  expect((await cubeB(t)).queue![0]).toMatchObject({ text: "멈춰서 남을 줄", note: AI_QUEUE_HELD });
  await t.api.startAi(1, "새 요청");
  const s = structuredClone(await t.api.getSnapshot());
  s.cubes[1]!.queue!.push({ id: "noted", conversation: s.cubes[1]!.conversation!, text: "거절된 줄", note: "이유" });
  t.push(s);
  await finish(t);
  const b = await cubeB(t);
  expect(b.ai).toMatchObject({ task: "새 요청", phase: "done" });
  expect(b.queue!.map((q) => q.text)).toEqual(["멈춰서 남을 줄", "거절된 줄"]);
  await t.api.sendQueuedAi(1, b.queue![0]!.id);
  expect((await cubeB(t)).ai).toMatchObject({ task: "멈춰서 남을 줄", phase: "run" });
});

it("거절된 첫 줄을 뒤의 줄이 앞질러 자동으로 시작하지 않는다(core와 같다)", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "첫 요청");
  await t.api.queueAi(1, "둘째");
  await t.api.queueAi(1, "셋째");
  const s = structuredClone(await t.api.getSnapshot());
  s.cubes[1]!.queue![0]!.note = "ChatGPT 계정을 연결해 주세요";
  t.push(s);
  await finish(t);
  const b = await cubeB(t);
  expect(b.ai).toMatchObject({ task: "첫 요청", phase: "done" });
  expect(b.queue!.map((q) => q.text)).toEqual(["둘째", "셋째"]);
});

it("기다리는 줄의 첨부는 스냅샷에 이름 · 크기만 싣고 꺼낼 때 돌려준다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "첫 요청");
  await t.api.queueAi(1, "둘째", [{ name: "a.txt", base64: "b25l" }]);
  const line = (await cubeB(t)).queue![0]!;
  expect(line.files).toEqual([{ name: "a.txt", size: 3 }]);
  expect(JSON.stringify(await t.api.getSnapshot())).not.toContain("b25l");
  expect(await t.api.unqueueAi(1, line.id)).toEqual([{ name: "a.txt", base64: "b25l" }]);
  await t.api.queueAi(1, "셋째", [{ name: "b.txt", base64: "b25l" }]);
  await finish(t);
  expect((await cubeB(t)).ai).toMatchObject({ task: "셋째", attachmentNames: ["b.txt"] });
});

it("작업 폴더를 모르는 지난 기록에는 core처럼 /btw를 거절한다", async () => {
  const t = createFakeApi();
  const s = structuredClone(await t.api.getSnapshot());
  await t.api.startAi(1, "옛 요청");
  const run = structuredClone(await t.api.getSnapshot());
  run.cubes[1]!.ai = { ...run.cubes[1]!.ai!, id: "nodir", conversation: "nodir", workDir: "", phase: "done" };
  run.cubes[1]!.conversation = "nodir";
  t.push(run);
  t.push({ ...s, cubes: s.cubes.map((c) => (c.slot === 1 ? { ...c, conversation: "nodir" } : c)) });
  expect((await cubeB(t)).ai).toBeUndefined();
  await expect(t.api.askAi(1, "nodir", "왜?")).rejects.toThrow("이 기록은 파일 위치를 몰라요");
});

it("대화를 지우면 그 대화의 대기열 줄도 지운다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "첫 요청");
  const first = (await cubeB(t)).ai!.id!;
  await t.api.queueAi(1, "둘째");
  const s = structuredClone(await t.api.getSnapshot());
  s.cubes[1]!.ai!.phase = "halt";
  s.cubes[1]!.queue!.push({ id: "keep", conversation: "other", text: "남길 줄" });
  t.push(s);
  await t.api.deleteAiConversation(first);
  expect((await cubeB(t)).queue!.map((q) => q.id)).toEqual(["keep"]);
});

it("보낸 때 보던 대화가 큐브가 보는 대화와 다르면 core처럼 시작 · 줄 세우기를 거절한다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "첫 요청", undefined, undefined, null);
  const first = (await cubeB(t)).conversation!;
  await expect(t.api.queueAi(1, "다른 대화 줄", undefined, "other")).rejects.toThrow("보던 대화가 바뀌었어요");
  await t.api.queueAi(1, "같은 대화 줄", undefined, first);
  await finish(t);
  expect((await cubeB(t)).ai).toMatchObject({ task: "같은 대화 줄", conversation: first });
  await t.api.stopAi(1);
  await expect(t.api.startAi(1, "새 대화로", undefined, undefined, null)).rejects.toThrow("보던 대화가 바뀌었어요");
});

it("대기열은 5개까지 받고 꺼내기는 그 줄을 뺀다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "첫 요청");
  const first = (await cubeB(t)).ai!.id!;
  await expect(t.api.queueAi(1, "  ")).rejects.toThrow("할 일을 적어 주세요");
  for (let i = 1; i <= 5; i++) await t.api.queueAi(1, `요청 ${i}`);
  await expect(t.api.queueAi(1, "여섯째")).rejects.toThrow("기다리는 요청은 5개까지예요");
  const queue = (await cubeB(t)).queue!;
  expect(queue.map((q) => q.text)).toEqual(["요청 1", "요청 2", "요청 3", "요청 4", "요청 5"]);
  expect(queue.every((q) => q.conversation === first)).toBe(true);
  await t.api.unqueueAi(1, queue[1]!.id);
  expect((await cubeB(t)).queue!.map((q) => q.text)).toEqual(["요청 1", "요청 3", "요청 4", "요청 5"]);
  await expect(t.api.unqueueAi(1, queue[1]!.id)).rejects.toThrow("찾을 수 없어요");
  // 일하는 중에는 지금 보내기도 시작 규칙대로 거절하고 줄을 남긴다
  await expect(t.api.sendQueuedAi(1, queue[0]!.id)).rejects.toThrow("이미 일하는 중이에요");
  expect((await cubeB(t)).queue).toHaveLength(4);
  // 멈춘 뒤에 보내면 그 줄의 대화로 시작하고 줄을 뺀다
  const s = structuredClone(await t.api.getSnapshot());
  s.cubes[1]!.ai!.phase = "halt";
  t.push(s);
  await t.api.sendQueuedAi(1, queue[0]!.id);
  const after = await cubeB(t);
  expect(after.ai).toMatchObject({ task: "요청 1", conversation: first });
  expect(after.queue!.map((q) => q.text)).toEqual(["요청 3", "요청 4", "요청 5"]);
});

it("작업 파일은 core처럼 기록의 폴더 안, 그 작업이 고친 파일만 연다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "문서 고치기");
  const s = await t.api.getSnapshot();
  const ai = s.cubes[1]!.ai!;
  ai.files = [
    { path: "docs/a.md", kind: "update" },
    { path: "gone.md", kind: "delete" },
  ];
  ai.phase = "done";
  t.push(s);
  expect(await t.api.resolveAiFile(ai.id!, "docs/./a.md")).toEqual({
    path: "/Users/me/cube-space/docs/a.md",
    reveal: false,
  });
  for (const p of ["../a.md", "docs/../../a.md", "/Users/me/cube-space/docs/a.md", "C:/x.md", ""])
    await expect(t.api.resolveAiFile(ai.id!, p)).rejects.toThrow("작업 폴더 밖의 파일은 열 수 없어요");
  await expect(t.api.resolveAiFile(ai.id!, "gone.md")).rejects.toThrow("파일을 찾을 수 없어요");
  await expect(t.api.readAiFile(ai.id!, "x.ts")).rejects.toThrow("마크다운 파일만 미리 볼 수 있어요");
  expect(await t.api.readAiFile(ai.id!, "docs/a.md")).toContain("# docs/a.md");
  expect(await t.api.existingAiFiles(ai.id!, ["gone.md", "docs/a.md", "../x"])).toEqual(["docs/a.md"]);
});

it("가짜도 허용 목록에 없는 형식을 거절하고, 폴더 없는 기록은 core처럼 먼저 거절한다", async () => {
  const t = createFakeApi();
  await t.api.startAi(1, "문서 고치기");
  const s = await t.api.getSnapshot();
  const ai = s.cubes[1]!.ai!;
  const refused = ["run.LNK", "evil.cmd.", "run.lnk ", "a.cmd::$DATA", "x.PY", "a.js"];
  const office = ["r.docx", "t.XLSX", "x.DOCX.", "s.pptx"];
  ai.files = [...refused, ...office, "a.ts"].map((path) => ({ path, kind: "add" as const }));
  ai.phase = "done";
  t.push(s);
  for (const p of refused)
    await expect(t.api.resolveAiFile(ai.id!, p), p).rejects.toThrow("이 파일 형식은 여기서 열 수 없어요");
  expect(await t.api.resolveAiFile(ai.id!, "a.ts")).toEqual({ path: "/Users/me/cube-space/a.ts", reveal: false });
  // Office는 core처럼 폴더에서 보이게 한다
  for (const p of office)
    expect(await t.api.resolveAiFile(ai.id!, p), p).toEqual({ path: `/Users/me/cube-space/${p}`, reveal: true });
  // 폴더 없는 기록: core처럼 세 메서드 모두 같은 이유로 거절(빈 목록이나 확장자 이유가 아님)
  const s2 = await t.api.getSnapshot();
  s2.cubes[1]!.ai = { ...s2.cubes[1]!.ai!, id: "nodir", workDir: "" };
  t.push(s2);
  await expect(t.api.existingAiFiles("nodir", ["a.md"])).rejects.toThrow("이 기록은 파일 위치를 몰라요");
  await expect(t.api.readAiFile("nodir", "x.ts")).rejects.toThrow("이 기록은 파일 위치를 몰라요");
  await expect(t.api.existingAiFiles("없음", ["a.md"])).rejects.toThrow("작업 기록을 찾을 수 없어요");
});

it("가짜 openLink도 main처럼 앞뒤 공백을 걷고 http · https만 연다", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  expect(await fakeShell.openLink("  HTTPS://c.test ")).toBe(true);
  for (const url of ["javascript:alert(1)", "file:///x", "httpx://a", ""])
    expect(await fakeShell.openLink(url)).toBe(false);
  expect(open.mock.calls.map((c) => c[0])).toEqual(["https://c.test/"]);
  open.mockRestore();
});

it("가짜도 AI가 같은 폴더에서 일하는 동안은 열지 않는다", async () => {
  const BUSY = "AI가 이 폴더에서 일하는 중이에요. 끝난 뒤 열어 주세요";
  const t = createFakeApi();
  await t.api.startAi(1, "문서 고치기");
  const s = await t.api.getSnapshot();
  const ai = s.cubes[1]!.ai!;
  ai.files = [{ path: "a.md", kind: "add" }];
  t.push(s);
  // 기록의 큐브가 일하는 중(run · ask)
  await expect(t.api.resolveAiFile(ai.id!, "a.md")).rejects.toThrow(BUSY);
  ai.phase = "ask";
  t.push(s);
  await expect(t.api.resolveAiFile(ai.id!, "a.md")).rejects.toThrow(BUSY);
  expect(await t.api.existingAiFiles(ai.id!, ["a.md"])).toEqual(["a.md"]);
  // 끝나면 연다. 다른 큐브가 같은 폴더에서 일하면 거절, 다른 폴더면 연다
  ai.phase = "done";
  s.cubes[0]!.ai = { ...ai, id: "other", phase: "run" };
  t.push(s);
  await expect(t.api.resolveAiFile(ai.id!, "a.md")).rejects.toThrow(BUSY);
  s.cubes[0]!.ai = { ...ai, id: "other", phase: "run", workDir: "/elsewhere" };
  t.push(s);
  expect(await t.api.resolveAiFile(ai.id!, "a.md")).toEqual({ path: "/Users/me/cube-space/a.md", reveal: false });
});
