import { expect, it, vi } from "vitest";
import type { UsageDraft } from "@cubespace/protocol";
import { createPresetAssistant } from "../src/presetAssistant";

const draft: UsageDraft = {
  name: "글쓰기",
  purpose: "원고",
  frame: "lecture",
  priorities: ["짧게"],
  flags: ["unverified"],
  stages: [{ key: "body", title: "직접 바꾼 본문", access: "write", tasks: ["사례 작성"], skills: [] }],
};

function setup(answer: unknown, options: { fail?: boolean; guide?: () => string | undefined } = {}) {
  const revise = vi.fn<(body: unknown) => Promise<{ promptVersion: string; revision: unknown }>>(async () => {
    return { promptVersion: "v", revision: answer };
  });
  const review = vi.fn<(body: unknown) => Promise<{ promptVersion: string; errors: string[]; suggestions: string[] }>>(
    async () => {
      if (options.fail) throw new Error("server");
      return { promptVersion: "v", ...(answer as { errors: string[]; suggestions: string[] }) };
    },
  );
  const a = createPresetAssistant({ revise, review }, options.guide);
  return { a, revise, review };
}
const change = { name: null, purpose: null, removeKeys: [], priorities: null, stageOrder: null, stageEdits: [] };

it("첨삭과 검토는 요청을 시작할 때 선택한 기본 지침의 본문을 보낸다", async () => {
  let body = "# 첨삭 지침";
  const r = setup({ ...change, reply: "답", errors: [], suggestions: [] }, { guide: () => body });
  await r.a.revise(draft, [], []);
  body = "# 검토 지침";
  await r.a.review(draft, []);
  expect(r.revise.mock.calls[0][0]).toMatchObject({ defaultGuide: "# 첨삭 지침" });
  expect(r.review.mock.calls[0][0]).toMatchObject({ defaultGuide: "# 검토 지침" });
});

it("작업 설정과 폴더는 서버에 보내지 않는다", async () => {
  const d = { ...draft, runSettings: { model: "private-model", workDir: "private-path" } };
  const r = setup({ ...change, reply: "답", errors: [], suggestions: [] });
  await r.a.revise(d, [], []);
  await r.a.review(d, []);
  expect(JSON.stringify([r.revise.mock.calls, r.review.mock.calls])).not.toContain("private-");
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
  expect(edit.revise.mock.calls[0][0]).toMatchObject({ messages, draft: { stages: [{ key }, { key: "body" }] } });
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
    return JSON.stringify((run.revise.mock.calls[0] ?? run.review.mock.calls[0])[0]);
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
