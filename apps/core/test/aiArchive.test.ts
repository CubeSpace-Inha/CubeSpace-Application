import { existsSync, readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { openAiArchive } from "../src/aiArchive";
import { prepareAiFiles } from "../src/aiAttachments";
import { askCodex } from "../src/askCodex";
import { codexDouble } from "./codexDouble";
import { rig } from "./rig";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it("같은 요청과 동시 슬롯을 구별하고 뒤늦은 답을 원래 기록에 남긴다", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
  dirs.push(dir);
  const archive = openAiArchive(dir);
  let reply!: (value: string) => void;
  const r = await rig({}, { archive, question: () => new Promise<string>((resolve) => (reply = resolve)) });
  r.store.change((s) => {
    for (const c of s.cubes.slice(0, 2)) {
      c.mode = "ai";
      c.settings = [{ usage: "u1", stage: "plan" }];
    }
  });
  await r.api.startAi(0, "같은 요청", undefined, [{ name: "도면.txt", base64: "b25l" }]);
  await r.api.startAi(1, "같은 요청");
  const first = r.store.get().cubes[0]!.ai!.id!;
  const other = r.store.get().cubes[1]!.ai!.id!;
  await expect(r.api.askAi(1, first, "다른 슬롯")).rejects.toThrow();
  await r.api.askAi(0, first, "읽은 파일은?");
  expect(r.store.get().cubes[0]!.ai!.phase).toBe("run");
  expect(r.store.get().cubes[0]!.ai!.flow).toEqual([]);
  archive.stageResult(first, 0, "기획 결과");
  await r.api.stopAi(0);
  await r.api.startAi(0, "같은 요청");
  const latest = r.store.get().cubes[0]!.ai!.id!;
  await expect(r.api.askAi(0, first, "옛 작업")).rejects.toThrow();
  reply("안내 파일");
  await vi.waitFor(async () => expect((await r.api.getAiHistory(first)).questions[0]?.answer).toBe("안내 파일"));
  expect(r.store.get().cubes[0]!.ai!.questions).toBeUndefined();
  const reopened = openAiArchive(dir);
  expect(
    reopened
      .list()
      .items.map((record) => record.id)
      .sort(),
  ).toEqual([first, other, latest].sort());
  expect(reopened.get(first)).toMatchObject({
    task: "같은 요청",
    name: "웹 앱 개발",
    phase: "halt",
    attachmentNames: ["도면.txt"],
    stages: [{ title: "기획", result: "기획 결과" }],
    questions: [{ question: "읽은 파일은?", answer: "안내 파일", stage: "기획" }],
  });
  expect(reopened.get(other).phase).toBe("interrupted");
  expect(reopened.get(latest).phase).toBe("interrupted");
});

it("질문은 읽기 전용 새 대화에서 현재 단계 맥락으로 답하고 닫힌다", async () => {
  const r = await rig();
  r.store.change((s) => {
    s.cubes[0]!.mode = "ai";
    s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
  });
  await r.api.startAi(0, "요구사항 정리");
  const ai = r.store.get().cubes[0]!.ai!;
  ai.flow = [{ kind: "say", id: "progress", text: "버튼을 확인했어요" }];
  ai.questions = Array.from({ length: 9 }, (_, i) => ({
    id: String(i),
    stage: "기획",
    question: `지난물음${i}`,
    answer: `지난답${i}`,
  }));
  ai.questions.push({ id: "pending", stage: "기획", question: "동시에 답변을 기다리는 질문" });
  const c = codexDouble({
    onCall(method, _params, d) {
      if (method === "thread/start") return { thread: { id: "side" } };
      if (method === "turn/start") {
        d.note("item/completed", {
          threadId: "side",
          turnId: "q",
          item: { type: "agentMessage", phase: "final_answer", text: "빨간 버튼" },
        });
        d.note("turn/completed", { threadId: "side", turn: { id: "q", status: "completed" } });
        return { turn: { id: "q" } };
      }
    },
  });
  expect(await askCodex(async () => c, ai, "무슨 버튼?")).toBe("빨간 버튼");
  expect(c.calls[0]?.params).toMatchObject({
    sandbox: "read-only",
    approvalPolicy: "never",
    ephemeral: true,
    cwd: "/work",
  });
  const text = JSON.stringify(c.calls[1]?.params);
  for (const term of ["기획", "요구사항 정리", "버튼을 확인했어요", "무슨 버튼?"]) expect(text).toContain(term);
  expect(text).toContain("지난물음8");
  expect(text).toContain("지난답8");
  expect(text).not.toContain("지난물음0");
  expect(text).not.toContain("동시에 답변을 기다리는 질문");
  expect(c.closed).toBe(true);
});

it("질문 첨부는 읽기 전용 질문 턴에서만 읽고 답변 후 지우며 기록은 이름만 남긴다", async () => {
  const data = mkdtempSync(join(tmpdir(), "ai-question-data-"));
  const work = mkdtempSync(join(tmpdir(), "ai-question-work-"));
  dirs.push(data, work);
  const archive = openAiArchive(data);
  let path = "";
  const c = codexDouble({
    onCall(method, params, d) {
      if (method === "thread/start") {
        expect(params).toMatchObject({ sandbox: "read-only", approvalPolicy: "never" });
        return { thread: { id: "side" } };
      }
      if (method === "turn/start") {
        const input = (params as { input: { text: string }[] }).input;
        path = JSON.parse(input[2]!.text.split("\n")[1]!)[0].path as string;
        expect(readFileSync(path, "utf8")).toBe("side file");
        d.note("item/completed", {
          threadId: "side",
          item: { type: "agentMessage", phase: "final_answer", text: "확인" },
        });
        d.note("turn/completed", { threadId: "side", turn: { status: "completed" } });
        return { turn: { id: "q" } };
      }
    },
  });
  const r = await rig(
    {},
    {
      archive,
      prepareQuestionFiles: (dir, files) => prepareAiFiles(data, dir, files),
      question: (ai, text, attachments) => askCodex(async () => c, ai, text, attachments),
    },
  );
  r.store.change((s) => {
    s.settings.prefs.workDir = work;
    s.cubes[0]!.mode = "ai";
    s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
  });
  await r.api.startAi(0, "원래 작업");
  const id = r.store.get().cubes[0]!.ai!.id!;
  await expect(r.api.askAi(0, id, "접수 전 거절", [{ name: "../x", base64: "eA==" }])).rejects.toThrow("첨부");
  expect(archive.get(id).questions).toEqual([]);
  await r.api.askAi(0, id, "자료는?", [{ name: "별도.txt", base64: "c2lkZSBmaWxl" }]);
  await vi.waitFor(() => expect(archive.get(id).questions[0]?.answer).toBe("확인"));
  expect(existsSync(path)).toBe(false);
  const ai = r.store.get().cubes[0]!.ai!;
  expect(ai.attachmentNames).toBeUndefined();
  expect(ai.task).toBe("원래 작업");
  expect(ai.flow).toEqual([]);
  const record = openAiArchive(data).get(id);
  expect(record.questions[0]).toMatchObject({ attachmentNames: ["별도.txt"], answer: "확인" });
  expect(JSON.stringify(record)).not.toContain("c2lkZSBmaWxl");
});

it("한 작업에 겹친 질문도 늦은 답과 실패를 각각의 질문에 남긴다", async () => {
  let fail!: (error: Error) => void;
  const first = new Promise<string>((_, reject) => (fail = reject));
  let finish!: (answer: string) => void;
  const second = new Promise<string>((resolve) => (finish = resolve));
  const r = await rig(
    {},
    {
      question: (_ai, text) => (text === "먼저" ? first : second),
    },
  );
  r.store.change((s) => {
    s.cubes[0]!.mode = "ai";
    s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
  });
  await r.api.startAi(0, "자료 읽기");
  const id = r.store.get().cubes[0]!.ai!.id!;
  await r.api.askAi(0, id, "먼저");
  await r.api.askAi(0, id, "나중");
  finish("두 번째 답");
  fail(new Error("연결 종료"));
  await vi.waitFor(async () =>
    expect((await r.api.getAiHistory(id)).questions).toMatchObject([
      { question: "먼저", error: "연결 종료" },
      { question: "나중", answer: "두 번째 답" },
    ]),
  );
  expect(r.store.get().cubes[0]!.ai!.phase).toBe("run");
  await r.api.stopAi(0);
});

it("디스크를 쓸 수 없어도 질문의 답과 저장 실패를 실행 중에 확인한다", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
  dirs.push(dir);
  writeFileSync(join(dir, "ai-history"), "폴더 아님");
  const archive = openAiArchive(dir);
  const r = await rig({}, { archive, question: async () => "별도 답" });
  r.store.change((s) => {
    s.cubes[0]!.mode = "ai";
    s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
  });
  await r.api.startAi(0, "저장 실패 확인");
  const id = r.store.get().cubes[0]!.ai!.id!;
  await r.api.askAi(0, id, "질문");
  await vi.waitFor(async () => expect((await r.api.getAiHistory(id)).questions[0]?.answer).toBe("별도 답"));
  await r.api.stopAi(0);
  expect(archive.get(id)).toMatchObject({ unsaved: true, phase: "halt" });
});

it("구조가 손상된 기록은 목록에서 건너뛴다", () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
  dirs.push(dir);
  const id = "00000000-0000-0000-0000-000000000000";
  mkdirSync(join(dir, "ai-history"));
  writeFileSync(
    join(dir, "ai-history", id + ".json"),
    JSON.stringify({ id, phase: "done", task: "깨진 기록", stages: [null], questions: [] }),
  );
  expect(openAiArchive(dir).list().items).toEqual([]);
});

it("도중에 멈춘 단계는 시작 때의 요청과 마지막 중간 응답을 이력에 남긴다", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
  dirs.push(dir);
  const archive = openAiArchive(dir);
  const r = await rig({}, { archive });
  r.store.change((s) => {
    s.cubes[0]!.mode = "ai";
    s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
    s.usages.find((u) => u.id === "u1")!.stages[0]!.tasks = ["사용자 요청 분류"];
  });
  await r.api.startAi(0, "기획해 줘");
  const id = r.store.get().cubes[0]!.ai!.id!;
  r.store.change((s) => {
    s.usages.find((u) => u.id === "u1")!.stages[0]!.tasks = ["변경한 요청"];
    s.cubes[0]!.ai!.flow = [{ id: "a", kind: "say", text: "있는 자료를 읽었습니다." }];
  });
  expect(openAiArchive(dir).get(id)).toMatchObject({
    phase: "interrupted",
    stages: [{ partial: "있는 자료를 읽었습니다." }],
  });
  await r.api.stopAi(0);
  const stage = openAiArchive(dir).get(id).stages[0];
  expect(stage).toEqual({ title: "기획", tasks: ["사용자 요청 분류"], partial: "있는 자료를 읽었습니다." });
});

it("단계 요청 필드가 없는 예전 기록도 읽을 수 있다", () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
  dirs.push(dir);
  const id = "00000000-0000-0000-0000-000000000002";
  mkdirSync(join(dir, "ai-history"));
  const record = {
    id,
    slot: 0,
    cube: "A",
    mac4: "A2:F0",
    started: 1,
    name: "옛 프리셋",
    task: "옛 요청",
    at: 0,
    phase: "done",
    stages: [{ title: "기획", result: "옛 결과" }],
    attachmentNames: [],
    questions: [],
  };
  writeFileSync(join(dir, "ai-history", id + ".json"), JSON.stringify(record));
  expect(openAiArchive(dir).get(id)).toEqual(record);
});

it("답을 기록하다 실패해도 처리되지 않은 거부로 core를 죽이지 않는다", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
  dirs.push(dir);
  const archive = openAiArchive(dir);
  const broken = {
    ...archive,
    question: (id: string, q: Parameters<typeof archive.question>[1]) => {
      if (q.answer) throw new Error("작업 기록을 찾을 수 없어요");
      archive.question(id, q);
    },
  };
  const unhandled = vi.fn();
  process.on("unhandledRejection", unhandled);
  try {
    const r = await rig({}, { archive: broken, question: async () => "답" });
    r.store.change((s) => {
      s.cubes[0]!.mode = "ai";
      s.cubes[0]!.settings = [{ usage: "u1", stage: "plan" }];
    });
    await r.api.startAi(0, "질문 기록 실패");
    const id = r.store.get().cubes[0]!.ai!.id!;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await r.api.askAi(0, id, "질문");
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(unhandled).not.toHaveBeenCalled();
    await r.api.stopAi(0);
  } finally {
    process.off("unhandledRejection", unhandled);
  }
});
