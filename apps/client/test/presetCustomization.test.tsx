import "./dialogSetup";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import type { PresetReview, PresetRevision, UsageDraft } from "@cubespace/protocol";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";

afterEach(cleanup);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
const absent = (name: string) => expect(screen.queryByRole("button", { name })).toBeNull();

async function editSaved() {
  const fake = createFakeApi();
  render(
    <MemoryRouter initialEntries={["/presets?open=u4"]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  await screen.findByRole("button", { name: "고치기" });
  click("고치기");
  return fake;
}

it("직접 고친 제목과 이어지는 두 요청을 반영한 최신 초안만 확정한다", async () => {
  const { api } = await editSaved();
  change("단계 이름", "시작 준비");
  const revise = vi.spyOn(api, "reviseUsage").mockImplementation(async (d, messages) => {
    const tasks = ["인용한 자료를 찾는다"];
    if (messages.at(-1)?.text.includes("출처")) {
      return {
        draft: {
          ...d,
          stages: d.stages.map((s) => (s.key === "sources" ? { ...s, tasks: [...s.tasks, "출처를 적는다"] } : s)),
        },
        reply: "자료 확인 단계에 출처 확인을 더했어요.",
      };
    }
    return {
      draft: { ...d, stages: [...d.stages, { key: "sources", title: "자료 확인", access: "read", tasks, skills: [] }] },
      reply: "자료 확인 단계를 추가했어요.",
    };
  });
  change("바꿀 것", "자료 확인 단계를 추가해 줘");
  click("보내기");
  await screen.findByText("자료 확인 단계를 추가했어요.");
  change("바꿀 것", "방금 넣은 단계에서 출처도 확인해 줘");
  click("보내기");
  await screen.findByText("자료 확인 단계에 출처 확인을 더했어요.");
  const [lastDraft, history] = revise.mock.calls[1]!;
  expect(lastDraft.stages[0]?.title).toBe("시작 준비");
  expect(history.map((m) => m.text)).toContain("자료 확인 단계를 추가했어요.");
  absent("확정");
  click("검토하기");
  await screen.findByRole("button", { name: "확정" });
  expect((await api.getSnapshot()).usages.find((u) => u.id === "u4")?.version).toBe(1);
  click("확정");
  await screen.findByRole("button", { name: "고치기" });
  const preset = (await api.getSnapshot()).usages.find((u) => u.id === "u4")!;
  expect(preset.version).toBe(2);
  expect(preset.stages).toHaveLength(5);
  expect(preset.stages.at(-1)?.tasks).toEqual(["인용한 자료를 찾는다", "출처를 적는다"]);
});

it("검토와 채팅 답변을 기다리면서 고친 초안을 늦은 응답이 덮어쓰지 않는다", async () => {
  const { api } = await editSaved();
  let reviewed!: (r: PresetReview) => void;
  vi.spyOn(api, "reviewUsage").mockReturnValueOnce(
    new Promise((r) => {
      reviewed = r;
    }),
  );
  click("검토하기");
  change("단계 이름", "직접 수정");
  await act(async () => reviewed({ token: "stale", errors: [], suggestions: [], writes: [] }));
  absent("확정");
  let revised!: (r: PresetRevision) => void;
  let submitted!: UsageDraft;
  vi.spyOn(api, "reviseUsage").mockImplementationOnce((d) => {
    submitted = d;
    return new Promise((r) => {
      revised = r;
    });
  });
  change("바꿀 것", "기획 단계를 보완해 줘");
  click("보내기");
  change("단계 이름", "마지막 직접 수정");
  await act(async () => revised({ draft: submitted, reply: "지난 답변" }));
  expect(screen.getByDisplayValue("마지막 직접 수정")).toBeTruthy();
  expect(screen.queryByText("지난 답변")).toBeNull();
  absent("확정");
});

it("연결이 끊겨도 초안과 채팅이 남고 재연결 후 다시 검토할 수 있다", async () => {
  const { api, push } = await editSaved();
  const saved = structuredClone(await api.getSnapshot());
  change("단계 이름", "발표 준비");
  change("바꿀 것", "출처도 확인해 줘");
  click("보내기");
  await screen.findByText("출처도 확인해 줘");
  await act(async () => push({ ...saved, cloud: { ...saved.cloud, on: false } }));
  expect(screen.getByText("서버에 연결해야 프리셋을 고치고 확정할 수 있어요")).toBeTruthy();
  expect((screen.getByRole("button", { name: "검토하기" }) as HTMLButtonElement).disabled).toBe(true);
  absent("확정");
  expect(screen.getByDisplayValue("발표 준비")).toBeTruthy();
  expect(screen.getByText("출처도 확인해 줘")).toBeTruthy();
  await act(async () => push(saved));
  click("검토하기");
  await screen.findByRole("button", { name: "확정" });
});

it("검토 중 채팅으로 보완하면 늦게 끝난 검토가 수정본을 승인하지 않는다", async () => {
  const { api } = await editSaved();
  let finish!: (r: PresetReview) => void;
  vi.spyOn(api, "reviewUsage").mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  click("검토하기");
  change("바꿀 것", "기획에서 독자를 확인해 줘");
  click("보내기");
  await screen.findByDisplayValue("기획에서 독자를 확인해 줘");
  await act(async () => finish({ errors: [], suggestions: [], writes: [], token: "old" }));
  absent("확정");
  expect(screen.getByRole("button", { name: "검토하기" })).toBeTruthy();
});

it("직접 수정 뒤 여러 차례 보완해도 이전 검토 의견과 선택한 단계를 함께 전달한다", async () => {
  const { api } = await editSaved();
  vi.spyOn(api, "reviewUsage").mockResolvedValueOnce({
    errors: [],
    suggestions: [
      { text: "출처 확인", kind: "ask" },
      { text: "날짜 확인", kind: "ask" },
    ],
    writes: [],
    token: "review",
  });
  click("검토하기");
  await screen.findByRole("button", { name: "확정" });
  change("단계 이름", "준비");
  const revise = vi.spyOn(api, "reviseUsage").mockImplementation(async (d, messages) => ({
    draft: { ...d, priorities: [...d.priorities, messages.at(-1)!.text] },
    reply: "요청을 반영했어요.",
  }));
  change("바꿀 것", "첫 번째 의견 적용");
  click("보내기");
  await screen.findByText("요청을 반영했어요.");
  change("바꿀 것", "두 번째도 적용");
  await act(async () => click("보내기"));
  const history = revise.mock.calls[1]![1];
  expect(history.filter((m) => m.text.includes("날짜 확인"))).toHaveLength(1);
  expect(history.at(-1)).toMatchObject({ text: "두 번째도 적용", stageKey: "plan" });
});

it("AI 템플릿의 원문으로 새 초안을 시작하고 수정된 복사본만 확정한다", async () => {
  const { api } = await editSaved();
  const generate = vi.spyOn(api, "draftUsage");
  const revise = vi.spyOn(api, "reviseUsage");
  const purpose = "자료를 읽고\n결론을 정리";
  change("프리셋 용도", purpose);
  change("단계 이름", "자료 확인");
  change("자료 확인 할 일 1", "인용문은 원문 그대로 둔다.");
  click("AI 템플릿");
  click("과정 템플릿");
  fireEvent.click(within(screen.getByRole("region", { name: "현재 프리셋" })).getByRole("button"));
  click("AI 템플릿으로 저장");
  change("템플릿 이름", "보고서");
  click("템플릿 저장");
  await screen.findByText("‘보고서’ 템플릿을 저장했어요.");
  click("목록으로");
  click("프리셋으로");
  click("새 프리셋");
  click("AI 템플릿");
  click("과정 템플릿");
  click("보고서");
  click("프리셋 만들기");
  expect((screen.getByRole("textbox", { name: "자료 확인 할 일 1" }) as HTMLInputElement).value).toBe(
    "인용문은 원문 그대로 둔다.",
  );
  expect(generate).not.toHaveBeenCalled();
  expect(revise).not.toHaveBeenCalled();
  change("프리셋 이름", "개발팀 보고서");
  const field = screen.getByRole("textbox", { name: "프리셋 용도" }) as HTMLTextAreaElement;
  expect(field.value).toBe(purpose);
  change("프리셋 용도", field.value + "한다.");
  change("자료 확인 할 일 1", "개발팀 결정 사항을 적는다.");
  change("바꿀 것", "자료 확인 단계에 출처를 적어 줘");
  click("보내기");
  await screen.findByText(/자료 확인 과정에 한 줄로 넣었어요/);
  expect(revise).toHaveBeenCalledTimes(1);
  click("검토하기");
  await screen.findByRole("button", { name: "확정" });
  click("확정");
  await screen.findByRole("heading", { name: "개발팀 보고서" });
  const snapshot = await api.getSnapshot();
  expect(snapshot.aiTemplates[0]!.purpose).toBe(purpose);
  expect(snapshot.usages.find((u) => u.name === "개발팀 보고서")?.purpose).toBe(purpose + "한다.");
  expect(snapshot.aiTemplates[0]!.stages[0]!.tasks[0]).toBe("인용문은 원문 그대로 둔다.");
  expect(snapshot.usages.find((u) => u.name === "개발팀 보고서")?.stages[0]?.tasks[0]).toBe(
    "개발팀 결정 사항을 적는다.",
  );
  expect(snapshot.usages.find((u) => u.id === "u4")?.version).toBe(1);
});

it("추천 템플릿을 내 템플릿에 저장하고 같은 단계와 문장으로 시작한다", async () => {
  const { api } = createFakeApi();
  render(
    <MemoryRouter initialEntries={["/presets"]}>
      <App api={api} />
    </MemoryRouter>,
  );
  await screen.findByRole("button", { name: "AI 템플릿" });
  click("AI 템플릿");
  click("과정 템플릿");
  for (const title of ["자료 요약", "선택지 비교", "실행 계획", "초안 다듬기"]) {
    click(title);
    expect(screen.getByRole("heading", { name: title })).toBeTruthy();
    click("목록으로");
  }
  click("선택지 비교");
  expect(screen.getByText("이번 선택의 목표와 꼭 지켜야 할 조건을 정리해 줘.")).toBeTruthy();
  expect(screen.getByText("어떤 조건에서 어느 선택지가 적합한지 이유와 함께 정리해 줘.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /2 비교하기/ }));
  expect(screen.getByText("각 선택지를 같은 기준으로 비교하고, 확인되지 않은 항목은 비워 둬.")).toBeTruthy();
  click("AI 템플릿으로 저장");
  change("템플릿 이름", "나의 비교 기준");
  click("템플릿 저장");
  await screen.findByRole("heading", { name: "나의 비교 기준" });
  click("목록으로");
  click("나의 비교 기준");
  click("프리셋 만들기");
  const saved = (await api.getSnapshot()).aiTemplates[0]!;
  expect(saved.stages).toHaveLength(3);
  expect(screen.getByDisplayValue(saved.stages[0]!.tasks[0]!)).toBeTruthy();
});

it("모델 목록을 못 읽으면 작업 설정에 오류와 다시 시도가 보이고 다시 읽으면 모델 이름이 나온다", async () => {
  const fake = createFakeApi();
  const real = fake.api.listAiModels.bind(fake.api);
  let fail = true;
  const list = vi
    .spyOn(fake.api, "listAiModels")
    .mockImplementation(() => (fail ? Promise.reject(new Error("모델 목록 실패")) : real()));
  render(
    <MemoryRouter initialEntries={["/presets?open=u4"]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  await screen.findByRole("button", { name: "고치기" });
  click("고치기");
  click("바꾸기");
  expect((await screen.findByRole("alert")).textContent).toContain("모델 목록 실패");
  fail = false;
  const calls = list.mock.calls.length;
  click("다시 시도");
  expect(await screen.findByRole("option", { name: "미리보기 모델" })).toBeTruthy();
  expect(list.mock.calls.length).toBeGreaterThan(calls);
  expect(screen.queryByText("모델 목록 실패")).toBeNull();
});
