import { existsSync, readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createRunArchive,
  type AiFlow,
  type AiHistoryRecord,
  type AiRun,
  type Cube,
  type Snapshot,
} from "@cubespace/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  await expect(r.api.askAi(0, other, "다른 대화 작업")).rejects.toThrow();
  reply("안내 파일");
  await vi.waitFor(async () => expect(archive.get(first).questions[0]?.answer).toBe("안내 파일"));
  expect(r.store.get().cubes[0]!.ai!.questions).toBeUndefined();
  const reopened = openAiArchive(dir);
  expect(reopened.conversation(first).runs.map((record) => record.id)).toEqual([first, latest]);
  expect(reopened.conversation(other).runs.map((record) => record.id)).toEqual([other]);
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
    expect((await r.api.getAiConversation(id)).runs[0]!.questions).toMatchObject([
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
  await vi.waitFor(async () => expect(archive.get(id).questions[0]?.answer).toBe("별도 답"));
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
  expect(openAiArchive(dir).conversations().items).toEqual([]);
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
  archive.flush(); // 일하는 중 변경은 2초 묶어 쓰므로 디스크를 읽기 전에 비운다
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
  expect(openAiArchive(dir).get(id)).toEqual({ ...record, conversation: id });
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

describe("대화", () => {
  const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
  const rec = (id: string, conversation: string, started: number, more: Partial<AiHistoryRecord> = {}) =>
    ({
      id,
      conversation,
      slot: 0,
      cube: "A",
      mac4: "A1:00",
      started,
      name: "프리셋",
      task: `요청 ${id}`,
      at: 0,
      phase: "done",
      stages: [{ title: "기획", result: `결과 ${id}` }],
      attachmentNames: [],
      questions: [],
      ...more,
    }) as AiHistoryRecord;
  // 디스크 대역: 파일 대신 맵에 둔다. remove는 몇 번째 호출에서 실패할지 정할 수 있다
  function fake(records: AiHistoryRecord[], failOn?: number) {
    const files = new Map(records.map((r) => [r.id, structuredClone(r)]));
    let calls = 0;
    const disk = {
      read: (id: string) => {
        const r = files.get(id);
        if (!r) throw new Error("없는 파일");
        return structuredClone(r);
      },
      write: (r: AiHistoryRecord) => void files.set(r.id, structuredClone(r)),
      remove: vi.fn((id: string) => {
        calls += 1;
        if (calls === failOn) throw new Error("EBUSY");
        files.delete(id);
      }),
    };
    const archive = createRunArchive(disk);
    for (const r of records) archive.restore(structuredClone(r));
    return { archive, disk, files };
  }
  const cube = (ai: AiRun) => ({ slot: 0, name: "A", mac4: "A1:00", ai }) as Cube;
  const run = (id: string, more: Partial<AiRun> = {}) =>
    ({
      id,
      phase: "run",
      task: "두 단계 일",
      step: 0,
      usage: "u1|all",
      stage: "all",
      name: "프리셋",
      frame: "f",
      frameVersion: 1,
      stages: [
        { key: "plan", title: "기획", access: "read", skills: [] },
        { key: "build", title: "구현", access: "write", skills: [] },
      ],
      at: 0,
      flow: [],
      workDir: "/work",
      read: [],
      ...more,
    }) as AiRun;
  const snap = (...cubes: Cube[]) => ({ cubes }) as Snapshot;

  it("같은 대화 번호의 작업은 한 대화로 묶이고 최근 대화가 위에 온다", () => {
    const { archive } = fake([
      rec("r1", "c1", 1, { task: "첫 요청\n둘째 줄" }),
      rec("r2", "c1", 2, { task: "다음 요청" }),
      rec("r3", "c2", 3),
    ]);
    const page = archive.conversations();
    expect(page.items.map((i) => i.id)).toEqual(["c2", "c1"]);
    expect(page.items[1]).toMatchObject({ runs: 2, title: "첫 요청", updated: 2, cube: "A", phase: "done" });
    expect(archive.conversation("c1").runs.map((r) => r.id)).toEqual(["r1", "r2"]);
  });

  it("옛 기록은 작업 하나짜리 대화로 읽힌다", () => {
    const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
    dirs.push(dir);
    const id = uuid(1);
    const old: Partial<AiHistoryRecord> = rec(id, "", 1);
    delete old.conversation;
    mkdirSync(join(dir, "ai-history"));
    writeFileSync(join(dir, "ai-history", id + ".json"), JSON.stringify(old));
    const archive = openAiArchive(dir);
    expect(archive.conversation(id).runs).toMatchObject([{ id, conversation: id }]);
    expect(archive.conversations().items.map((i) => i.id)).toEqual([id]);
  });

  it("새 필드가 틀린 기록은 그 필드만 버린다", () => {
    const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
    dirs.push(dir);
    const id = uuid(2);
    mkdirSync(join(dir, "ai-history"));
    const bad = { ...rec(id, id, 1), flow: "x", suggestions: [1], files: [{ path: 3 }], workDir: 5 };
    writeFileSync(join(dir, "ai-history", id + ".json"), JSON.stringify(bad));
    const archive = openAiArchive(dir);
    expect(archive.conversations().items.map((i) => i.id)).toEqual([id]);
    const record = archive.get(id);
    expect(record.task).toBe(`요청 ${id}`);
    for (const key of ["flow", "suggestions", "files", "workDir"] as const) expect(record[key]).toBeUndefined();
  });

  it("검색은 요청과 단계 결과에서 대소문자 없이 찾는다", () => {
    const { archive } = fake([
      rec("r1", "c1", 1, { stages: [{ title: "기획", result: "Fixed the Login page" }] }),
      rec("r2", "c2", 2),
      rec("r3", "c3", 3, { task: "LOGIN 화면 손보기" }),
    ]);
    expect(archive.conversations("login").items.map((i) => i.id)).toEqual(["c3", "c1"]);
    expect(archive.conversations("없는 말")).toEqual({ items: [], more: false });
  });

  it("20개 넘는 대화는 쪽으로 나뉜다", () => {
    const { archive } = fake(Array.from({ length: 21 }, (_, i) => rec(`r${i}`, `c${i}`, i)));
    const first = archive.conversations(undefined, 0);
    expect(first.items).toHaveLength(20);
    expect(first.more).toBe(true);
    expect(archive.conversations(undefined, 1)).toMatchObject({ items: [{ id: "c0" }], more: false });
  });

  it("두 단계 작업의 앞 단계 과정도 기록에 남는다", () => {
    const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
    dirs.push(dir);
    const archive = openAiArchive(dir);
    const id = uuid(3);
    const rows: AiRun["flow"] = [
      { id: "a", kind: "say", text: "읽어 볼게요" },
      { id: "b", kind: "act", verb: "read", text: "README.md", busy: false },
      { id: "c", kind: "end", text: "기획 끝" },
    ];
    for (let n = 0; n <= rows.length; n++)
      archive.observe(snap(cube(run(id, { conversation: "c1", flow: rows.slice(0, n) }))));
    // 단계 전환: 실행기가 화면 흐름을 prev 한 줄로 접는다
    archive.observe(
      snap(cube(run(id, { conversation: "c1", at: 1, flow: [{ id: "prev-0", kind: "prev", text: "기획" }] }))),
    );
    const record = openAiArchive(dir).get(id);
    expect(record.flow?.map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(record).toMatchObject({ conversation: "c1", workDir: "/work" });
  });

  it("지우다 실패하면 남은 기록은 목록에 남고 다시 지울 수 있다", () => {
    const { archive, disk } = fake([rec("r1", "c1", 1), rec("r2", "c1", 2)], 2);
    expect(() => archive.removeConversation("c1")).toThrow("일부 기록을 지우지 못했어요. 다시 지워 주세요");
    expect(archive.conversations().items).toMatchObject([{ id: "c1", runs: 1 }]);
    expect(archive.conversation("c1").runs.map((r) => r.id)).toEqual(["r2"]);
    archive.removeConversation("c1");
    expect(disk.remove.mock.calls.map(([id]) => id)).toEqual(["r1", "r2", "r2"]);
    expect(archive.conversations().items).toEqual([]);
  });

  it("일부만 지워져도 보던 큐브를 비워 지운 기록이 되살아나지 않는다", async () => {
    const { archive } = fake([rec("r1", "c1", 1), rec("r2", "c1", 2)], 2);
    const r = await rig({}, { archive });
    r.store.change((s) => {
      s.cubes[0]!.ai = run("r1", { conversation: "c1", phase: "done" });
      s.cubes[0]!.conversation = "c1";
    });
    await expect(r.api.deleteAiConversation("c1")).rejects.toThrow("일부 기록을 지우지 못했어요");
    expect(r.store.get().cubes[0]!.conversation).toBeNull();
    expect(r.store.get().cubes[0]!.ai).toBeUndefined();
    r.store.change((s) => void (s.cubes[0]!.battPct = 40));
    expect(archive.conversation("c1").runs.map((x) => x.id)).toEqual(["r2"]);
  });

  it("대화를 지우면 그 작업 파일이 모두 지워진다", () => {
    const { archive, disk, files } = fake([rec("r1", "c1", 1), rec("r2", "c1", 2), rec("r3", "c2", 3)]);
    archive.removeConversation("c1");
    expect(disk.remove.mock.calls.map(([id]) => id).sort()).toEqual(["r1", "r2"]);
    expect([...files.keys()]).toEqual(["r3"]);
    expect(() => archive.conversation("c1")).toThrow("작업 기록을 찾을 수 없어요.");
    expect(archive.conversations().items.map((i) => i.id)).toEqual(["c2"]);
    disk.remove.mockClear();
    for (const phase of ["run", "ask"] as const) {
      archive.observe(snap(cube(run("r4", { conversation: "c2", phase }))));
      expect(() => archive.removeConversation("c2")).toThrow("진행 중인 작업이 있는 대화는 지울 수 없어요");
    }
    expect(disk.remove).not.toHaveBeenCalled();
    expect(archive.conversation("c2").runs).toHaveLength(2);

    // 실제 디스크에서는 ai-history/<id>.json만 지운다
    const dir = mkdtempSync(join(tmpdir(), "ai-archive-"));
    dirs.push(dir);
    const id = uuid(4);
    mkdirSync(join(dir, "ai-history"));
    writeFileSync(join(dir, "ai-history", id + ".json"), JSON.stringify(rec(id, "c9", 1)));
    writeFileSync(join(dir, "ai-history", "keep.txt"), "남김");
    openAiArchive(dir).removeConversation("c9");
    expect(existsSync(join(dir, "ai-history", id + ".json"))).toBe(false);
    expect(existsSync(join(dir, "ai-history", "keep.txt"))).toBe(true);
    expect(openAiArchive(dir).conversations().items).toEqual([]);
  });

  it("앞 내용은 최근 3개 결과와 오래된 요청 첫 줄을 12,000자 안에 담는다", () => {
    const short = [1, 2, 3, 4, 5].map((i) =>
      rec(`s${i}`, "c1", i, {
        task: `요청${i}\n자세히${i}`,
        stages: [{ title: "기획", result: i === 5 ? "x".repeat(5000) : `결과${i}` }],
      }),
    );
    const long = [1, 2, 3, 4, 5].map((i) =>
      rec(`l${i}`, "c2", 10 + i, {
        task: `긴요청${i}` + "가".repeat(5000),
        stages: [{ title: "기획", result: "나".repeat(5000) }],
      }),
    );
    const { archive } = fake([...short, ...long]);
    const text = archive.contextFor("c1");
    expect(text.startsWith("앞서 이 대화에서 한 일")).toBe(true);
    expect(text.length).toBeLessThanOrEqual(12_000);
    for (const term of ["요청1", "요청2", "요청3", "자세히3", "결과3", "결과4", "자세히5"])
      expect(text).toContain(term);
    for (const term of ["자세히1", "결과1", "자세히2", "결과2"]) expect(text).not.toContain(term);
    expect(text).toContain("x".repeat(4000));
    expect(text).not.toContain("x".repeat(4001));
    expect(text.indexOf("요청1")).toBeLessThan(text.indexOf("요청5"));

    const full = archive.contextFor("c2");
    expect(full.length).toBeLessThanOrEqual(12_000);
    expect(full).toContain("긴요청5");
    expect(full).not.toContain("긴요청1");
    expect(archive.contextFor("없는 대화")).toBe("");
  });

  it("latest는 그 큐브의 가장 최근 대화", () => {
    const { archive } = fake([
      rec("r1", "c1", 1),
      rec("r2", "c3", 2, { mac4: "B2:00" }),
      rec("r3", "c2", 3),
      rec("r4", "c1", 0),
    ]);
    expect(archive.latest("A1:00")).toBe("c2");
    expect(archive.latest("B2:00")).toBe("c3");
    expect(archive.latest("ZZ:ZZ")).toBeNull();
  });

  it("추천은 그 작업 기록에 남는다", () => {
    const { archive } = fake([rec("r1", "c1", 1)]);
    archive.suggest("r1", ["테스트 추가", "문서 정리"]);
    expect(archive.get("r1").suggestions).toEqual(["테스트 추가", "문서 정리"]);
  });

  it("끝난 시각은 처음 끝난 때 한 번만 남는다", () => {
    const { archive } = fake([]);
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1000);
      archive.observe(snap(cube(run("r1", { phase: "run" }))));
      expect(archive.get("r1").ended).toBeUndefined();
      vi.setSystemTime(5000);
      archive.observe(snap(cube(run("r1", { phase: "done" }))));
      expect(archive.get("r1")).toMatchObject({ started: 1000, ended: 5000 });
      vi.setSystemTime(9000);
      archive.observe(snap(cube(run("r1", { phase: "fail" }))));
      expect(archive.get("r1").ended).toBe(5000);
    } finally {
      vi.useRealTimers();
    }
  });

  describe("쓰기 묶기", () => {
    const row = (n: number) => ({ id: `f${n}`, kind: "act", verb: "read", text: `파일 ${n}`, busy: false }) as AiFlow;
    const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i + 1));
    function counted() {
      const { disk, files } = fake([]);
      const write = vi.fn(disk.write);
      return { archive: createRunArchive({ ...disk, write }), write, files };
    }
    const at = (ms: number) => vi.advanceTimersByTime(ms);
    afterEach(() => vi.useRealTimers());

    it("일하는 중 과정만 바뀌면 2초에 한 번만 쓴다", () => {
      vi.useFakeTimers();
      const { archive, write, files } = counted();
      archive.observe(snap(cube(run("r1"))));
      expect(write).toHaveBeenCalledTimes(1);
      for (let n = 1; n <= 5; n++) archive.observe(snap(cube(run("r1", { flow: rows(n) }))));
      expect(write).toHaveBeenCalledTimes(1);
      expect(archive.get("r1").flow).toHaveLength(5);
      at(2_000);
      expect(write).toHaveBeenCalledTimes(2);
      expect(files.get("r1")!.flow).toHaveLength(5);
    });

    it("계속 바뀌어도 예약은 미뤄지지 않는다", () => {
      vi.useFakeTimers();
      const { archive, write } = counted();
      archive.observe(snap(cube(run("r1"))));
      for (let n = 1; n <= 5; n++) {
        archive.observe(snap(cube(run("r1", { flow: rows(n) }))));
        at(1_000);
      }
      expect(write.mock.calls.length).toBeGreaterThanOrEqual(3);
    });

    it("끝나면 바로 쓰고 남은 예약은 옛 내용으로 덮지 않는다", () => {
      vi.useFakeTimers();
      const { archive, write, files } = counted();
      archive.observe(snap(cube(run("r1"))));
      archive.observe(snap(cube(run("r1", { flow: rows(2) }))));
      archive.observe(snap(cube(run("r1", { flow: rows(2), phase: "done" }))));
      expect(files.get("r1")!.phase).toBe("done");
      const count = write.mock.calls.length;
      at(2_000);
      expect(write).toHaveBeenCalledTimes(count);
      expect(files.get("r1")!.phase).toBe("done");
    });

    it("과정 변경 뒤 끝나고 지우면 2초 뒤에도 파일이 다시 생기지 않는다", () => {
      vi.useFakeTimers();
      const { archive, files } = counted();
      archive.observe(snap(cube(run("r1"))));
      archive.observe(snap(cube(run("r1", { flow: rows(2) }))));
      archive.observe(snap(cube(run("r1", { flow: rows(2), phase: "done" }))));
      archive.removeConversation("r1");
      at(2_000);
      expect(files.has("r1")).toBe(false);
    });

    it("flush는 남은 예약을 바로 쓴다", () => {
      vi.useFakeTimers();
      const { archive, write, files } = counted();
      archive.observe(snap(cube(run("r1"))));
      archive.observe(snap(cube(run("r1", { flow: rows(3) }))));
      archive.flush();
      expect(write).toHaveBeenCalledTimes(2);
      expect(files.get("r1")!.flow).toHaveLength(3);
      at(5_000);
      expect(write).toHaveBeenCalledTimes(2);
    });

    it("디스크 없는 저장소는 묶지 않는다", () => {
      vi.useFakeTimers();
      const archive = createRunArchive();
      archive.observe(snap(cube(run("r1"))));
      archive.observe(snap(cube(run("r1", { flow: rows(4) }))));
      expect(archive.get("r1").flow).toHaveLength(4);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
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
