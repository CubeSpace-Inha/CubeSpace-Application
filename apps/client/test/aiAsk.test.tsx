import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { stageCheckpoint, type Snapshot } from "@cubespace/protocol";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { AiScreen } from "../src/renderer/screens/AiScreen";
import type { ShellApi } from "../src/shell";

afterEach(cleanup);

const shell: ShellApi = {
  pickFolder: () => Promise.resolve(null),
  closeAiWindow: () => {},
  openAiWindow: () => Promise.resolve(),
  openMain: () => Promise.resolve(),
  openAccess: () => Promise.resolve(),
  openLink: () => Promise.resolve(false),
  openAiFile: () => Promise.resolve(),
  onGo: () => () => {},
};
function mount(s: Snapshot) {
  const fake = createFakeApi(structuredClone(s));
  const answerAi = vi.spyOn(fake.api, "answerAi");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  return { ...fake, answerAi };
}
const card = () => screen.findByRole("group", { name: "GPT의 물음" });
const input = () => screen.queryByRole("textbox", { name: /^(이번에 할 일|이어서 시킬 일)$/ });

// 기획이 끝나고 설계를 시작하기 전에 묻는 단계 확인(앞 결과가 5줄)
function stage(): Snapshot {
  const s = structuredClone(FIXTURES.aiRun!);
  const ai = s.cubes[1]!.ai!;
  ai.phase = "ask";
  ai.progression = "review";
  ai.ask = stageCheckpoint(ai);
  const prev = ai.flow.find((f) => f.kind === "prev")!;
  if (prev.kind === "prev") prev.result = "첫 줄\n둘째 줄\n셋째 줄\n넷째 줄\n다섯째 줄";
  return s;
}

it("물음이 오면 입력칸 대신 카드가 뜨고 답하면 돌아온다", async () => {
  const { answerAi } = mount(FIXTURES.ask!);
  const group = await card();
  expect(input()).toBeNull();
  expect(within(group).getByText("파일을 고쳐도 될까요?")).toBeTruthy();
  expect(within(group).getByText(/구현: /)).toBeTruthy();
  expect(within(group).getByText(/폴더 안에서만/)).toBeTruthy();
  expect(within(group).getByText(/이번 작업 동안/)).toBeTruthy();
  expect(within(group).getByText(/명령 실행 포함/)).toBeTruthy();
  expect(within(group).getByText("큐브를 두드려도 돼요. 점 하나는 한 번, 둘은 두 번")).toBeTruthy();
  expect(within(group).getByRole("button", { name: "예, 고쳐도 돼요" })).toBeTruthy();
  fireEvent.click(within(group).getByRole("button", { name: "아니오" }));
  expect(answerAi).toHaveBeenCalledWith(1, false, {
    runId: FIXTURES.ask!.cubes[1]!.ai!.id ?? null,
    at: 0,
    kind: "write",
  });
  await waitFor(() => expect(input()).toBeTruthy());
  expect(screen.queryByRole("group", { name: "GPT의 물음" })).toBeNull();
});

it("카드가 떠도 예 단추로 초점이 가지 않는다", async () => {
  mount(FIXTURES.ask!);
  const group = await card();
  expect(group.contains(document.activeElement)).toBe(false);
  expect(document.activeElement).not.toBe(within(group).getByRole("button", { name: "예, 고쳐도 돼요" }));
});

it("카드에서 Esc는 아무 일도 하지 않는다", async () => {
  const { answerAi } = mount(FIXTURES.ask!);
  const group = await card();
  fireEvent.keyDown(within(group).getByRole("button", { name: "아니오" }), { key: "Escape" });
  expect(answerAi).not.toHaveBeenCalled();
  expect(screen.getByRole("group", { name: "GPT의 물음" })).toBeTruthy();
});

it("단계 확인은 다음 단계 이름으로 시작 단추와 앞 결과 3줄을 보인다", async () => {
  const { answerAi } = mount(stage());
  const group = await card();
  expect(within(group).getByRole("button", { name: "설계 시작" })).toBeTruthy();
  expect(within(group).getByRole("button", { name: "여기서 중지" })).toBeTruthy();
  expect(within(group).queryByText(/명령 실행 포함/)).toBeNull(); // 설계는 읽기만 한다
  expect(within(group).getByText("셋째 줄")).toBeTruthy();
  expect(within(group).queryByText("넷째 줄")).toBeNull();
  const more = within(group).getByRole("button", { name: "더 보기" });
  fireEvent.click(more);
  expect(within(group).getByText("다섯째 줄")).toBeTruthy();
  fireEvent.click(within(group).getByRole("button", { name: "설계 시작" }));
  expect(answerAi).toHaveBeenCalledWith(1, true, expect.objectContaining({ kind: "stage", at: 1 }));
});

it("줄바꿈 없는 긴 앞 결과도 3줄로 접어 보이고 더 보기를 준다", async () => {
  // jsdom은 글을 그리지 않으므로 접힌 글 상자가 넘치는 것만 흉내 낸다(3줄로 자르는 일은 CSS line-clamp가 한다)
  const tall = (h: number) =>
    function (this: HTMLElement) {
      return this.classList.contains("clamp") ? h : 0;
    };
  const sh = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(tall(600));
  const ch = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(tall(60));
  onTestFinished(() => {
    sh.mockRestore();
    ch.mockRestore();
  });
  const s = stage();
  const prev = s.cubes[1]!.ai!.flow.find((f) => f.kind === "prev")!;
  const long = "확인할 항목 ".repeat(350).trim();
  if (prev.kind === "prev") prev.result = long;
  mount(s);
  const group = await card();
  expect(within(group).getByText(long).closest(".clamp")).toBeTruthy();
  fireEvent.click(within(group).getByRole("button", { name: "더 보기" }));
  expect(within(group).getByText(long).closest(".clamp")).toBeNull();
  expect(within(group).getByRole("button", { name: "접기" })).toBeTruthy();
  expect(within(group).getByRole("button", { name: "설계 시작" })).toBeTruthy();
});

it("답 보내기가 실패하면 카드 안에 이유를 보인다", async () => {
  const { answerAi } = mount(FIXTURES.ask!);
  answerAi.mockRejectedValue(new Error("질문이 바뀌었어요. 현재 질문을 확인해 주세요."));
  const group = await card();
  fireEvent.click(within(group).getByRole("button", { name: "예, 고쳐도 돼요" }));
  const alert = await within(group).findByRole("alert");
  expect(alert.textContent).toBe("질문이 바뀌었어요. 현재 질문을 확인해 주세요.");
  expect((within(group).getByRole("button", { name: "아니오" }) as HTMLButtonElement).disabled).toBe(false);
});
