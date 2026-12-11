import "./dialogSetup";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

afterEach(cleanup);

async function openEditor() {
  const fake = createFakeApi(FIXTURES.good!);
  render(
    <MemoryRouter initialEntries={["/presets?open=u1"]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "고치기" }));
  return fake.api;
}

const pipe = () => within(screen.getByRole("group", { name: "과정" }));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const title = () => screen.getByRole<HTMLInputElement>("textbox", { name: "단계 이름" });

it("다섯 번째 단계를 만들고 권한과 할 일을 정한 뒤 앞뒤로 옮긴다", async () => {
  const api = await openEditor();
  press("단계 추가");
  expect(pipe().getAllByRole("button")).toHaveLength(5);
  fireEvent.change(title(), { target: { value: "출처 확인" } });
  const access = within(screen.getByRole("group", { name: "파일 접근 권한" }));
  expect(access.getByRole("button", { name: "읽기만", pressed: true })).toBeTruthy();
  fireEvent.click(access.getByRole("button", { name: "읽기·쓰기" }));
  const task = screen.getByRole("textbox", { name: "출처 확인에 할 일 더하기" });
  fireEvent.keyDown(task, { key: "Enter", target: { value: "참고문헌을 쓴다" } });
  press("앞으로 이동");
  expect(pipe().getAllByRole("button")[3]!.getAttribute("aria-pressed")).toBe("true");
  press("뒤로 이동");
  expect(pipe().getAllByRole("button")[4]!.textContent).toContain("출처 확인");
  expect(access.getByRole("button", { name: "읽기·쓰기", pressed: true })).toBeTruthy();
  expect(screen.getByDisplayValue("참고문헌을 쓴다")).toBeTruthy();
  fireEvent.click(within(screen.getByRole("group", { name: "담을 범위" })).getByRole("button", { name: "출처 확인" }));
  expect(button("큐브 C").disabled).toBe(true);
  expect((await api.getSnapshot()).usages.find((u) => u.id === "u1")!.stages).toHaveLength(4);
});

it("배정된 단계를 삭제하면 해당 큐브를 알리고 한 단계는 남긴다", async () => {
  const api = await openEditor();
  press("단계 삭제");
  expect(screen.getByText(/확정하면.*큐브 B.*배정이 풀려요/)).toBeTruthy();
  expect((await api.getSnapshot()).cubes[1]!.settings).toEqual([{ usage: "u1", stage: "plan" }]);
  press("단계 삭제");
  press("단계 삭제");
  expect(button("단계 삭제").disabled).toBe(true);
  expect(screen.queryByRole("group", { name: "담을 범위" })).toBeNull();
});

it("세부 지침을 지워도 연결한 스킬은 해당 단계에 남는다", async () => {
  await openEditor();
  fireEvent.click(pipe().getByRole("button", { name: /구현/ }));
  const stageSkills = () => within(screen.getByRole("group", { name: "이 단계의 스킬" }));
  const instructions = within(screen.getByRole("group", { name: "세부 지침" }));
  const text = "화면을 구현할 때 frontend-design 스킬을 사용한다";
  fireEvent.keyDown(instructions.getByRole("textbox", { name: "구현에 할 일 더하기" }), {
    key: "Enter",
    target: { value: text },
  });
  expect(instructions.getByDisplayValue(text)).toBeTruthy();
  fireEvent.click(instructions.getAllByRole("button", { name: /할 일 \d+ 지우기/ }).at(-1)!);
  expect(instructions.queryByDisplayValue(text)).toBeNull();
  expect(stageSkills().getByRole("button", { name: "구현에서 frontend-design 빼기" })).toBeTruthy();
  fireEvent.click(pipe().getByRole("button", { name: /설계/ }));
  expect(stageSkills().queryByText("frontend-design")).toBeNull();
});

it("스킬을 받는 중에 단계를 옮기면 처음 고른 단계에 들어간다", async () => {
  const api = await openEditor();
  let finish!: () => void;
  api.installSkill = () => new Promise<void>((resolve) => (finish = resolve));
  press("스킬 넣기");
  fireEvent.click(
    within(screen.getByRole("group", { name: "넣을 스킬" })).getByRole("checkbox", { name: "theme-factory 선택" }),
  );
  press("적용");
  press("설치하고 적용");
  press("뒤로 이동");
  await act(async () => finish());
  expect(button("기획에서 theme-factory 빼기")).toBeTruthy();
  fireEvent.click(pipe().getByRole("button", { name: /설계/ }));
  expect(screen.queryByRole("button", { name: /theme-factory 빼기/ })).toBeNull();
});

it("할 일 입력칸에 쓰는 동안 늦은 첨삭 응답이 도착해도 입력이 남는다", async () => {
  const api = await openEditor();
  let finish!: () => void;
  api.reviseUsage = (draft) =>
    new Promise((resolve) => {
      finish = () =>
        resolve({
          draft: {
            ...draft,
            stages: draft.stages.map((s, i) => (i === 0 ? { ...s, tasks: ["이전 초안의 답변"] } : s)),
          },
          reply: "기획을 고쳤어요",
        });
    });
  fireEvent.change(screen.getByRole("textbox", { name: "바꿀 것" }), { target: { value: "기획을 고쳐 줘" } });
  press("보내기");
  const task = screen.getByRole<HTMLInputElement>("textbox", { name: "기획 할 일 1" });
  fireEvent.change(task, { target: { value: "직접 고치는 중" } });
  await act(async () => finish());
  expect(task.value).toBe("직접 고치는 중");
  expect(screen.queryByText("기획을 고쳤어요")).toBeNull();
});

it("검토에서 받은 모든 오류와 제안 및 쓰기 허용 단계를 확정 전에 보여 준다", async () => {
  const api = await openEditor();
  const lines = (xs: string[]) => xs.map((text) => ({ text, kind: "ask" as const }));
  const errors = lines(["기획에서 작성할 파일이 정해지지 않았어요.", "설계와 검토의 지시가 충돌해요."]);
  const suggestions = lines(["기획에 독자를 적어 주세요.", "검토 범위를 정해 주세요."]);
  api.reviewUsage = async () => ({ errors, suggestions, writes: ["기획", "설계"] });
  press("검토하기");
  const review = within(await screen.findByRole("region", { name: "검토 결과" }));
  for (const line of [...errors, ...suggestions]) expect(review.getByText(line.text)).toBeTruthy();
  expect(review.getByText(/새로 파일을 쓸 수 있는 단계.*기획, 설계/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "확정" })).toBeNull();
});

it("기존 프리셋의 용도만 첨삭하면 확정 전에 최신 용도가 보이고 저장본에는 확정 후 반영된다", async () => {
  const api = await openEditor();
  const sheet = within(screen.getByRole("complementary", { name: "프리셋" }));
  const before = (await api.getSnapshot()).usages.find((u) => u.id === "u1")!;
  const purpose = "접근성을 고려한 웹 앱 개발";
  api.reviseUsage = async (draft) => ({ draft: { ...draft, purpose }, reply: "용도를 바꿨어요." });
  fireEvent.change(screen.getByRole("textbox", { name: "바꿀 것" }), {
    target: { value: "용도에 접근성을 포함해 줘" },
  });
  press("보내기");
  await screen.findByText("용도를 바꿨어요.");
  expect((sheet.getByRole("textbox", { name: "프리셋 용도" }) as HTMLTextAreaElement).value).toBe(purpose);
  expect((await api.getSnapshot()).usages.find((u) => u.id === "u1")!.purpose).toBe(before.purpose);
  press("검토하기");
  fireEvent.click(await sheet.findByRole("button", { name: "확정" }));
  await screen.findByRole("button", { name: "고치기" });
  const saved = (await api.getSnapshot()).usages.find((u) => u.id === "u1")!;
  expect(saved.purpose).toBe(purpose);
  expect(saved.version).toBe(before.version + 1);
  expect(within(screen.getByRole("complementary", { name: "프리셋" })).getByText(purpose)).toBeTruthy();
});
