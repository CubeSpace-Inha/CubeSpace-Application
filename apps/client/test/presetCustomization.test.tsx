import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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
    suggestions: ["출처 확인", "날짜 확인"],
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
