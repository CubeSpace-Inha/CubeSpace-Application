import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ATTACHMENT_BYTES, ATTACHMENT_LIMIT_MESSAGE, type Snapshot } from "@cubespace/protocol";
import { afterEach, expect, it, vi } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES, OK } from "../src/renderer/dev/fixtures";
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
  const fake = createFakeApi(s);
  const spies = {
    queueAi: vi.spyOn(fake.api, "queueAi"),
    askAi: vi.spyOn(fake.api, "askAi"),
    startAi: vi.spyOn(fake.api, "startAi"),
    stopAi: vi.spyOn(fake.api, "stopAi"),
  };
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  return { ...fake, spies };
}
const box = () =>
  screen.findByRole("textbox", { name: /^(이번에 할 일|이어서 시킬 일)$/ }) as Promise<HTMLTextAreaElement>;
const enter = (t: HTMLElement) => fireEvent.keyDown(t, { key: "Enter" });
const done = (suggestions: string[] | "wait" | undefined): Snapshot => {
  const s = structuredClone(FIXTURES.aiDone!);
  if (suggestions) s.cubes[1]!.ai!.suggestions = suggestions;
  return s;
};

it("질문 보내기 단추가 없다", async () => {
  mount(FIXTURES.aiRun!);
  await box();
  expect(screen.queryByRole("button", { name: "질문 보내기" })).toBeNull();
  expect(screen.getByPlaceholderText("이어서 시킬 일 · /btw 로 따로 묻기")).toBeTruthy();
});

it("일하는 중 보낸 글은 대기열에 들어가고 꺼내기 · 지우기가 된다", async () => {
  const { spies, api } = mount(FIXTURES.aiRun!);
  const t = await box();
  fireEvent.change(t, { target: { value: "끝나면 문서도 고쳐 줘" } });
  enter(t);
  expect(await screen.findByText("끝나면 문서도 고쳐 줘")).toBeTruthy();
  expect(screen.getByText("지금 작업 끝나면 보냄")).toBeTruthy();
  expect(spies.queueAi).toHaveBeenCalledWith(
    1,
    "끝나면 문서도 고쳐 줘",
    undefined,
    (await api.getSnapshot()).cubes[1]!.conversation,
  );
  expect(spies.askAi).not.toHaveBeenCalled();
  expect(spies.startAi).not.toHaveBeenCalled();
  await waitFor(() => expect(t.value).toBe(""));

  fireEvent.click(screen.getByRole("button", { name: "입력칸으로 꺼내기" }));
  await waitFor(() => expect(t.value).toBe("끝나면 문서도 고쳐 줘"));
  expect(screen.queryByText("지금 작업 끝나면 보냄")).toBeNull();
  expect((await api.getSnapshot()).cubes[1]!.queue).toBeUndefined();

  enter(t);
  await screen.findByText("지금 작업 끝나면 보냄");
  fireEvent.click(screen.getByRole("button", { name: "기다리는 요청 지우기" }));
  await waitFor(() => expect(screen.queryByText("지금 작업 끝나면 보냄")).toBeNull());
  expect(t.value).toBe("");
});

it("5개를 넘기면 이유가 보이고 멈춘 뒤에는 지금 보내기가 생긴다", async () => {
  const s = structuredClone(FIXTURES.aiRun!);
  const id = s.cubes[1]!.ai!.id!;
  s.cubes[1]!.queue = Array.from({ length: 5 }, (_, i) => ({ id: `q${i}`, conversation: id, text: `줄 ${i}` }));
  const { push, api } = mount(s);
  const t = await box();
  fireEvent.change(t, { target: { value: "여섯째" } });
  enter(t);
  expect((await screen.findByRole("alert")).textContent).toBe("기다리는 요청은 5개까지예요");
  expect(screen.queryByRole("button", { name: "지금 보내기" })).toBeNull();

  const halted = structuredClone(s);
  halted.cubes[1]!.ai!.phase = "halt";
  halted.cubes[1]!.queue![0]!.note = "큐브를 패드에 올려 주세요";
  act(() => push(halted));
  expect(await screen.findByText("큐브를 패드에 올려 주세요")).toBeTruthy();
  const send = vi.spyOn(api, "sendQueuedAi");
  fireEvent.click(screen.getAllByRole("button", { name: "지금 보내기" })[0]!);
  expect(send).toHaveBeenCalledWith(1, "q0");
});

it("/btw는 작업과 따로 묻고 대기열에 넣지 않는다", async () => {
  const s = FIXTURES.aiRun!;
  const { spies } = mount(s);
  const t = await box();
  fireEvent.change(t, { target: { value: "/btw 지금 어느 파일 봐?" } });
  enter(t);
  await waitFor(() => expect(spies.askAi).toHaveBeenCalledWith(1, s.cubes[1]!.ai!.id, "지금 어느 파일 봐?"));
  expect(spies.queueAi).not.toHaveBeenCalled();
  expect(screen.queryByText("지금 작업 끝나면 보냄")).toBeNull();
  await waitFor(() => expect(t.value).toBe(""));
});

it("/를 치면 명령 메뉴가 뜨고 Esc로 닫힌다", async () => {
  const { spies } = mount(FIXTURES.aiRun!);
  const t = await box();
  fireEvent.change(t, { target: { value: "/" } });
  const list = screen.getByRole("listbox", { name: "명령" });
  const option = within(list).getByRole("option", { name: /\/btw/ });
  expect(option.getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(t, { key: "Escape" });
  expect(screen.queryByRole("listbox", { name: "명령" })).toBeNull();
  expect(spies.stopAi).not.toHaveBeenCalled();

  fireEvent.change(t, { target: { value: "" } });
  fireEvent.change(t, { target: { value: "/b" } });
  fireEvent.keyDown(t, { key: "Enter" });
  expect(t.value).toBe("/btw ");
  expect(screen.queryByRole("listbox", { name: "명령" })).toBeNull();
  expect(spies.queueAi).not.toHaveBeenCalled();
});

it("빈 대화에서는 /btw가 흐리고 고를 수 없다", async () => {
  mount(OK);
  const t = await box();
  fireEvent.change(t, { target: { value: "/" } });
  const option = screen.getByRole("option", { name: /\/btw/ });
  expect(option.getAttribute("aria-disabled")).toBe("true");
  expect(within(option).getByText("물을 작업이 없어요")).toBeTruthy();
  fireEvent.keyDown(t, { key: "Enter" });
  expect(t.value).toBe("/");
});

it("작업 폴더를 모르는 옛 기록의 대화에서는 /btw가 까닭과 함께 흐리다", async () => {
  const fake = createFakeApi(OK);
  const s = structuredClone(await fake.api.getSnapshot());
  await fake.api.startAi(1, "옛 요청");
  const run = structuredClone(await fake.api.getSnapshot());
  run.cubes[1]!.ai = { ...run.cubes[1]!.ai!, id: "nodir", conversation: "nodir", workDir: "", phase: "done" };
  run.cubes[1]!.conversation = "nodir";
  fake.push(run);
  fake.push({ ...s, cubes: s.cubes.map((c) => (c.slot === 1 ? { ...c, conversation: "nodir" } : c)) });
  const askAi = vi.spyOn(fake.api, "askAi");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await screen.findByRole("heading", { name: "옛 요청" });
  const t = await box();
  fireEvent.change(t, { target: { value: "/" } });
  const option = screen.getByRole("option", { name: /\/btw/ });
  expect(option.getAttribute("aria-disabled")).toBe("true");
  expect(within(option).getByText("이 기록은 파일 위치를 몰라 물을 수 없어요")).toBeTruthy();
  expect((screen.getByRole("button", { name: "따로 묻기 (/btw)" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(t, { target: { value: "/btw 무엇을 했나요?" } });
  enter(t);
  expect(askAi).not.toHaveBeenCalled();
  expect((await screen.findByRole("alert")).textContent).toBe("이 기록은 파일 위치를 몰라 물을 수 없어요");
});

it("점 세 개 메뉴의 따로 묻기는 입력칸에 /btw 를 넣는다", async () => {
  mount(FIXTURES.aiRun!);
  const t = await box();
  fireEvent.click(screen.getByRole("button", { name: "따로 묻기 (/btw)" }));
  expect(t.value).toBe("/btw ");
});

it("추천 알약을 누르거나 Tab을 치면 입력칸에 들어가고 보내지 않는다", async () => {
  const { spies } = mount(done(["테스트 더 쓰기", "바뀐 파일 검토하기"]));
  const t = await box();
  const group = screen.getByRole("group", { name: "다음에 할 일" });
  expect(within(group).getByText("다음")).toBeTruthy();
  expect(
    within(group)
      .getAllByRole("button")
      .map((b) => b.textContent),
  ).toEqual(["테스트 더 쓰기Tab", "바뀐 파일 검토하기"]);
  fireEvent.click(within(group).getByRole("button", { name: "바뀐 파일 검토하기" }));
  expect(t.value).toBe("바뀐 파일 검토하기");

  fireEvent.change(t, { target: { value: "" } });
  fireEvent.keyDown(t, { key: "Tab" });
  expect(t.value).toBe("테스트 더 쓰기");
  expect(spies.startAi).not.toHaveBeenCalled();
  expect(spies.queueAi).not.toHaveBeenCalled();
});

it("추천을 기다리는 동안 안내 한 줄", async () => {
  mount(done("wait"));
  await box();
  expect(screen.getByText("다음 할 일을 고르는 중")).toBeTruthy();
  expect(screen.queryByRole("group", { name: "다음에 할 일" })).toBeNull();
});

it("일하는 중 Esc는 작업을 멈춘다", async () => {
  const { spies } = mount(FIXTURES.aiRun!);
  const t = await box();
  fireEvent.keyDown(t, { key: "Escape" });
  expect(spies.stopAi).toHaveBeenCalledWith(1);
});

it("초점이 body에 있어도 일하는 중 Esc는 작업을 멈춘다", async () => {
  const { spies } = mount(FIXTURES.aiRun!);
  const t = await box();
  t.blur();
  expect(document.activeElement).toBe(document.body);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(spies.stopAi).toHaveBeenCalledWith(1);
});

it("Esc는 열린 $ 스킬 목록부터 닫고 멈추지 않는다", async () => {
  const s = structuredClone(FIXTURES.aiRun!);
  const run = s.cubes[1]!.ai!;
  run.stages[run.at]!.skills = ["anthropics-skills-frontend-design"];
  const { spies } = mount(s);
  await box();
  fireEvent.click(document.querySelector(".skb")!);
  expect(screen.getByRole("menu", { name: "이 과정의 스킬" })).toBeTruthy();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(screen.queryByRole("menu", { name: "이 과정의 스킬" })).toBeNull();
  expect(spies.stopAi).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(spies.stopAi).toHaveBeenCalledWith(1);
});

it("Esc는 열린 대화 서랍부터 닫고 멈추지 않는다", async () => {
  const { spies } = mount(FIXTURES.aiRun!);
  await box();
  fireEvent.click(screen.getByRole("button", { name: "대화 목록 열기" }));
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(spies.stopAi).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(spies.stopAi).toHaveBeenCalledOnce();
});

it("대화 검색칸의 Esc는 검색어를 지우고 초점을 빼며 멈추지 않는다", async () => {
  const { spies } = mount(FIXTURES.aiRun!);
  await box();
  const nav = screen.getByRole("navigation", { name: "대화 목록" });
  const search = within(nav).getByRole("searchbox", { name: "대화 검색" }) as HTMLInputElement;
  search.focus();
  fireEvent.change(search, { target: { value: "로그인" } });
  fireEvent.keyDown(search, { key: "Escape" });
  expect(search.value).toBe("");
  expect(spies.stopAi).not.toHaveBeenCalled();
  fireEvent.keyDown(search, { key: "Escape" });
  expect(document.activeElement).not.toBe(search);
  expect(spies.stopAi).not.toHaveBeenCalled();
});

it("삭제 확인이 떠 있으면 Esc는 확인만 닫고 멈추지 않는다", async () => {
  const { spies } = mount(FIXTURES.aiRun!);
  await box();
  const nav = screen.getByRole("navigation", { name: "대화 목록" });
  const menus = await within(nav).findAllByRole("button", { name: / 메뉴$/ });
  fireEvent.click(menus.at(-1)!);
  fireEvent.click(within(nav).getByRole("menuitem", { name: "삭제" }));
  expect(within(nav).getByText("삭제할까요? 되돌릴 수 없어요")).toBeTruthy();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(within(nav).queryByText("삭제할까요? 되돌릴 수 없어요")).toBeNull();
  expect(spies.stopAi).not.toHaveBeenCalled();
});

it("꺼내기는 대기열 줄의 첨부도 입력칸에 되돌린다", async () => {
  const { api } = mount(FIXTURES.aiRun!);
  const t = await box();
  await act(() => api.queueAi(1, "이 도면 봐", [{ name: "도면.txt", base64: "b25l" }]));
  expect(await screen.findByLabelText("첨부 1개")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "입력칸으로 꺼내기" }));
  await waitFor(() => expect(t.value).toBe("이 도면 봐"));
  expect(screen.getByRole("button", { name: "도면.txt 첨부 삭제" })).toBeTruthy();
  expect(screen.queryByLabelText("첨부 1개")).toBeNull();
});

it("꺼낼 첨부가 한도를 넘으면 줄을 남기고 알린다", async () => {
  const s = structuredClone(FIXTURES.aiRun!);
  const id = s.cubes[1]!.ai!.id!;
  s.cubes[1]!.queue = [
    { id: "q0", conversation: id, text: "큰 파일", files: [{ name: "큰.bin", size: ATTACHMENT_BYTES + 1 }] },
  ];
  const { api } = mount(s);
  const unqueue = vi.spyOn(api, "unqueueAi");
  await box();
  fireEvent.click(screen.getByRole("button", { name: "입력칸으로 꺼내기" }));
  expect((await screen.findByRole("alert")).textContent).toBe(ATTACHMENT_LIMIT_MESSAGE);
  expect(unqueue).not.toHaveBeenCalled();
  expect(screen.getByText("큰 파일")).toBeTruthy();
});

it("끝난 작업에서는 Esc가 아무것도 하지 않는다", async () => {
  const { spies } = mount(done(undefined));
  const t = await box();
  fireEvent.keyDown(t, { key: "Escape" });
  expect(spies.stopAi).not.toHaveBeenCalled();
});

it("빈 입력칸에서 위 화살표는 지난 요청을 부른다", async () => {
  const s = done(undefined);
  mount(s);
  const t = await box();
  fireEvent.keyDown(t, { key: "ArrowUp" });
  expect(t.value).toBe(s.cubes[1]!.ai!.task);
  fireEvent.keyDown(t, { key: "ArrowDown" });
  expect(t.value).toBe("");
});
