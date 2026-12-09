import "./dialogSetup";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import type { GuideShelf } from "@cubespace/protocol";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";

afterEach(cleanup);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

async function open(api = createFakeApi().api) {
  render(
    <MemoryRouter initialEntries={["/presets"]}>
      <App api={api} />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "AI 템플릿" }));
  return api;
}

it("내 지침을 비공개로 저장하고 기본으로 지정하면 새 프리셋에서 바로 쓸 수 있다", async () => {
  const api = await open();
  expect(screen.getByRole("button", { name: "기본 지침", pressed: true })).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "새 지침" }));
  change("지침 이름", "자료 확인");
  const body = "# 검토\n\n- 원문을 함께 적어 줘.\n  - 인용은 그대로 둬.";
  change("Markdown 본문", body);
  click("지침 저장");
  await screen.findByRole("heading", { name: "자료 확인" });
  expect((await api.guideLibrary({ kind: "list" })).mine[0]).toMatchObject({
    name: "자료 확인",
    body,
    published: false,
  });
  click("기본으로 사용");
  await screen.findByRole("button", { name: "기본 해제" });
  click("공유하기");
  await screen.findByRole("button", { name: "공유 해제" });
  click("공유 해제");
  await screen.findByRole("button", { name: "공유하기" });
  click("지침 편집");
  change("Markdown 본문", body + "\n- 날짜 확인");
  click("지침 저장");
  await screen.findByRole("button", { name: "지침 편집" });
  expect((await api.getSnapshot()).defaultGuide?.body).toBe(body + "\n- 날짜 확인");
  click("목록으로");
  click("프리셋으로");
  click("새 프리셋");
  expect(screen.getByText("기본 지침 적용 중 · 자료 확인")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "용도" })).toBeTruthy();
  click("AI 템플릿");
  fireEvent.click(await screen.findByRole("button", { name: "자료 확인" }));
  click("기본 해제");
  await screen.findByRole("button", { name: "기본으로 사용" });
  expect((await api.getSnapshot()).defaultGuide).toBeUndefined();
});

it("인기 지침은 가져온 횟수로 정렬하고 원문 확인 뒤 내 사본으로 가져온다", async () => {
  const first = { id: crypto.randomUUID(), name: "짧은 답변", body: "- 한 줄", imports: 2, published: true };
  const top = {
    id: crypto.randomUUID(),
    name: "번역 원칙",
    body: "# 원문\n<img src=x>를 그대로 적어 줘.",
    imports: 8,
    published: true,
  };
  const shelf: GuideShelf = { mine: [], popular: [first, top] };
  const api = createFakeApi(undefined, { shelf, copies: {} }).api;
  const library = vi.spyOn(api, "guideLibrary");
  const activate = vi.spyOn(api, "setDefaultGuide");
  await open(api);
  const popular = await screen.findByRole("region", { name: "인기 공개 지침" });
  const names = within(popular)
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label"));
  expect(names).toEqual(["번역 원칙", "짧은 답변"]);
  click("번역 원칙");
  click("Markdown 원문");
  expect(screen.getByText(top.body, { normalizer: (s) => s }).tagName).toBe("PRE");
  click("내 지침으로 가져오기");
  await screen.findByRole("button", { name: "기본으로 사용" });
  expect(library).toHaveBeenCalledWith({ kind: "import", id: top.id });
  expect(activate).not.toHaveBeenCalled();
  click("지침 편집");
  change("Markdown 본문", "내 사본에만 적용할 지침");
  click("지침 저장");
  await screen.findByRole("button", { name: "지침 편집" });
  click("목록으로");
  fireEvent.click(within(popular).getByRole("button", { name: "번역 원칙" }));
  click("Markdown 원문");
  expect(screen.getByText(top.body, { normalizer: (s) => s }).tagName).toBe("PRE");
  expect(within(popular).getByText("가져오기 9회")).toBeTruthy();
});

it("저장 요청이 실패해도 본문과 ID를 유지해 한 번만 다시 저장한다", async () => {
  const api = createFakeApi().api;
  const original = api.guideLibrary;
  const lib = vi.spyOn(api, "guideLibrary");
  await open(api);
  fireEvent.click(await screen.findByRole("button", { name: "새 지침" }));
  change("지침 이름", "내 작업");
  change("Markdown 본문", "근거를 적는다");
  let reject!: (reason: Error) => void;
  lib.mockImplementationOnce(
    () =>
      new Promise((_resolve, r) => {
        reject = r;
      }),
  );
  click("지침 저장");
  click("지침 저장");
  await act(async () => reject(new Error("연결 실패")));
  expect(screen.getByRole("alert").textContent).toContain("연결 실패");
  expect(screen.getByDisplayValue("근거를 적는다")).toBeTruthy();
  lib.mockImplementation(original);
  click("지침 저장");
  await screen.findByRole("heading", { name: "내 작업" });
  const saves = lib.mock.calls.map(([c]) => c).filter((c) => c.kind === "save");
  expect(saves).toHaveLength(2);
  expect(saves[0]).toEqual(saves[1]);
});

it("지침이 있어도 세 가지 Markdown 작성 예시를 열고 원본을 보존한 채 저장한다", async () => {
  const api = createFakeApi().api;
  await api.guideLibrary({ kind: "save", guide: { id: crypto.randomUUID(), name: "기존", body: "내 지침" } });
  await open(api);
  const examples = await screen.findByRole("region", { name: "작성 예시" });
  for (const name of ["작업 원칙", "자료·근거 확인", "문서 작성"]) {
    fireEvent.click(within(examples).getByRole("button", { name }));
    expect(screen.getByRole("heading", { name })).toBeTruthy();
    click("목록으로");
  }
  click("문서 작성");
  click("예시로 작성");
  change("지침 이름", "팀 문서 작성");
  const text = (screen.getByRole("textbox", { name: "Markdown 본문" }) as HTMLTextAreaElement).value;
  expect(text).toContain("# 문서 작성");
  change("Markdown 본문", text + "\n- 팀 용어집을 참고한다.");
  click("지침 저장");
  await screen.findByRole("heading", { name: "팀 문서 작성" });
  expect((await api.guideLibrary({ kind: "list" })).mine).toHaveLength(2);
  click("목록으로");
  fireEvent.click(within(examples).getByRole("button", { name: "문서 작성" }));
  click("Markdown 원문");
  expect(screen.getByText(text, { normalizer: (s) => s }).tagName).toBe("PRE");
});
