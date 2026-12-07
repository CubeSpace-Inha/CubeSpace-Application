import { existsSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import type { UsageDraft } from "@cubespace/protocol";
import { codexDouble } from "./codexDouble";
import { createPresetAssistant } from "../src/presetAssistant";

const draft: UsageDraft = {
  name: "글쓰기",
  purpose: "원고",
  frame: "lecture",
  priorities: ["짧게"],
  flags: ["unverified"],
  stages: [{ key: "body", title: "직접 바꾼 본문", access: "write", tasks: ["사례 작성"], skills: [] }],
};

function setup(answer: unknown, options: { silent?: boolean; mcp?: boolean; fail?: boolean } = {}) {
  let cwd = "";
  const c = codexDouble({
    onCall(method, _, tools) {
      if (method === "thread/start") return { thread: { id: "T" } };
      if (method === "mcpServerStatus/list") return { data: options.mcp ? [{ name: "shared" }] : [], nextCursor: null };
      if (method !== "turn/start") throw new Error(method);
      if (!options.silent) {
        tools.note("item/completed", {
          threadId: "T",
          turnId: "U",
          item: { type: "agentMessage", phase: "final_answer", text: JSON.stringify(answer) },
        });
        tools.note("turn/completed", {
          threadId: "T",
          turn: { id: "U", status: options.fail ? "failed" : "completed" },
        });
      }
      return { turn: { id: "U" } };
    },
  });
  const a = createPresetAssistant(
    async (dir) => {
      cwd = dir;
      expect(readdirSync(dir)).toEqual([]);
      return c;
    },
    options.silent ? 25 : 3_000,
  );
  return { a, c, cwd: () => cwd };
}

const change = { name: null, purpose: null, removeKeys: [], priorities: null, stageOrder: null, stageEdits: [] };

it("빈 작업 폴더에서 읽기 전용으로 검토하고 폴더와 프로세스를 정리한다", async () => {
  const { a, c, cwd } = setup({ errors: [], suggestions: [] });
  await a.review(draft, []);
  expect(c.calls[0]?.params).toMatchObject({
    cwd: cwd(),
    sandbox: "read-only",
    environments: [],
    ephemeral: true,
    approvalPolicy: "never",
  });
  expect(c.calls.find((x) => x.method === "turn/start")?.params).toMatchObject({ outputSchema: { type: "object" } });
  expect(existsSync(cwd())).toBe(false);
  expect(c.closed).toBe(true);
});

it("첨삭·검토에서 선택한 모델과 세기를 쓰고 로컬 작업 폴더는 보내지 않는다", async () => {
  const settings = { model: "chosen", effort: "high", workDir: "/private/local-folder" };
  const d = { ...draft, runSettings: settings };
  const rev = setup({ ...change, reply: "어느 단계인가요?" });
  await rev.a.revise(d, [], []);
  const check = setup({ errors: [], suggestions: [] });
  await check.a.review(d, []);
  for (const { c } of [rev, check]) {
    expect(c.calls.find((x) => x.method === "thread/start")!.params).toMatchObject({
      model: "chosen",
      sandbox: "read-only",
    });
    expect(c.calls.find((x) => x.method === "turn/start")!.params).toMatchObject({ effort: "high" });
    expect(JSON.stringify(c.calls)).not.toContain(settings.workDir);
  }
});

it("기존 키와 수동 첨삭은 보존하고 새 과정을 앞에 넣는다. 후속 대화는 새 키로 일부 필드만 고친다", async () => {
  const { a } = setup({
    reply: "조사를 추가했어요",
    ...change,
    stageOrder: ["new", "body"],
    stageEdits: [{ key: "new", title: "자료 조사", access: "read", tasks: ["찾기"], skills: [] }],
  });
  const first = await a.revise(draft, [{ who: "u", text: "그 앞에 자료 조사를 추가" }], []);
  const key = first.draft!.stages[0]!.key;
  expect(key).not.toBe("new");
  expect(first.draft!.stages[1]).toEqual(draft.stages[0]);
  const edit = setup({
    reply: "조사에 출처를 추가했어요",
    ...change,
    stageEdits: [{ key, title: null, access: null, tasks: ["찾기", "출처 확인"], skills: null }],
  });
  const messages = [
    { who: "a" as const, text: first.reply },
    { who: "u" as const, text: "방금 추가한 단계에 출처도 확인", stageKey: key },
  ];
  const second = await edit.a.revise(first.draft!, messages, []);
  expect(second.draft).toEqual({
    ...draft,
    stages: [{ key, title: "자료 조사", access: "read", tasks: ["찾기", "출처 확인"], skills: [] }, ...draft.stages],
  });
  const turn = edit.c.calls.find((x) => x.method === "turn/start")!.params as { input: { text: string }[] };
  expect(JSON.parse(turn.input[0]!.text)).toMatchObject({ messages, draft: { stages: [{ key }, { key: "body" }] } });
});

it("변경 없는 확인 질문에는 초안을 내지 않고, 없는 키를 수정한 응답은 거절한다", async () => {
  const ask = setup({ reply: "어느 단계인가요?", ...change });
  await expect(ask.a.revise(draft, [], [])).resolves.toEqual({ draft: null, reply: "어느 단계인가요?" });
  const empty = setup({ reply: "삭제", ...change, removeKeys: ["body"] });
  await expect(empty.a.revise(draft, [], [])).rejects.toThrow(/단계/);
  const bad = setup({
    reply: "수정",
    ...change,
    stageEdits: [{ key: "누락", title: "제목", tasks: null, skills: null, access: null }],
  });
  await expect(bad.a.revise(draft, [], [])).rejects.toThrow();
});

it("내용 충돌과 선택 의견을 분리하고 오류 턴·깨진 검토 결과는 통과시키지 않는다", async () => {
  const advice = { errors: ["본문의 두 지시가 충돌해요"], suggestions: ["근거를 표시하세요"] };
  await expect(setup(advice).a.review(draft, [])).resolves.toEqual(advice);
  await expect(setup({ errors: "없음", suggestions: [] }).a.review(draft, [])).rejects.toThrow();
  await expect(setup(advice, { fail: true }).a.review(draft, [])).rejects.toThrow();
});

it("공유 MCP가 보이면 데이터를 보내기 전에 종료하고 제한 시간이 지나도 프로세스를 회수한다", async () => {
  const unsafe = setup(null, { mcp: true });
  await expect(unsafe.a.review(draft, [])).rejects.toThrow();
  expect(unsafe.c.calls.some((x) => x.method === "turn/start")).toBe(false);
  const timed = setup(null, { silent: true });
  await expect(timed.a.review(draft, [])).rejects.toThrow(/시간/);
  expect(timed.c.closed).toBe(true);
  expect(existsSync(timed.cwd())).toBe(false);
});

it("첨삭은 목록과 연결한 PC 스킬, 검토는 현재 연결한 스킬만 전송한다", async () => {
  const skills = ["list", "attached", "private"].map((id) => ({
    id,
    name: id,
    desc: id,
    source: id === "list" ? ("list" as const) : ("pc" as const),
    installed: true,
    version: 1,
    url: null,
    access: "read" as const,
    license: null,
  }));
  const d = { ...draft, stages: draft.stages.map((st) => ({ ...st, skills: ["attached"] })) };
  function input(run: ReturnType<typeof setup>) {
    return (run.c.calls.find((x) => x.method === "turn/start")!.params as { input: { text: string }[] }).input[0]!.text;
  }
  const revise = { key: "body", title: null, access: null, tasks: ["사례 요약"], skills: [] };
  const rev = setup({ ...change, reply: "지침을 바꿨어요", stageEdits: [revise] });
  const edited = await rev.a.revise(d, [], skills);
  expect(edited.draft!.stages[0]!.skills).toEqual(["attached"]);
  const remove = setup({
    ...change,
    reply: "연결을 해제했어요",
    stageEdits: [{ ...revise, removeSkillIds: ["attached"] }],
  });
  expect(
    (await remove.a.revise(d, [{ who: "u", text: "attached 스킬을 빼 줘" }], skills)).draft!.stages[0]!.skills,
  ).toEqual([]);
  expect(JSON.parse(input(rev)).skills.map((s: { id: string }) => s.id)).toEqual(["list", "attached"]);
  const check = setup({ errors: [], suggestions: [] });
  await check.a.review(d, skills);
  expect(JSON.parse(input(check)).skills.map((s: { id: string }) => s.id)).toEqual(["attached"]);
});
