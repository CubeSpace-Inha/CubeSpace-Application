import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { startAi, type Snapshot } from "@cubespace/protocol";
import { afterEach, expect, it, vi } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES, OK } from "../src/renderer/dev/fixtures";
import { AiScreen } from "../src/renderer/screens/AiScreen";
import type { ShellApi } from "../src/shell";

afterEach(cleanup);

function shellMock(pick: string | null = "/Users/me/other-proj"): ShellApi & { openMain: ReturnType<typeof vi.fn> } {
  return {
    pickFolder: vi.fn(() => Promise.resolve(pick)),
    openMain: vi.fn(() => Promise.resolve()),
    closeAiWindow: vi.fn(),
    openAiWindow: vi.fn(() => Promise.resolve()),
    openAccess: () => Promise.resolve(),
    openLink: () => Promise.resolve(false),
    openAiFile: () => Promise.resolve(),
    onGo: () => () => {},
  };
}
function mount(s: Snapshot = OK, shell = shellMock()) {
  const fake = createFakeApi(s);
  const spies = {
    startAi: vi.spyOn(fake.api, "startAi"),
    stopAi: vi.spyOn(fake.api, "stopAi"),
    answerAi: vi.spyOn(fake.api, "answerAi"),
    setPrefs: vi.spyOn(fake.api, "setPrefs"),
  };
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  return { ...fake, shell, spies };
}
const box = () =>
  screen.findByRole("textbox", { name: /^(이번에 할 일|이어서 시킬 일)$/ }) as Promise<HTMLTextAreaElement>;

it("진행 중 AI 창 닫기는 작업을 멈추지 않는다", async () => {
  const { spies, shell } = mount(FIXTURES.aiRun!);
  fireEvent.click(await screen.findByRole("button", { name: "AI 창 닫기" }));
  expect(shell.closeAiWindow).toHaveBeenCalledOnce();
  expect(spies.stopAi).not.toHaveBeenCalled();
});

it("macOS에서는 제목 줄의 기본 창 단추로 닫으므로 머리의 ✕를 뺀다", async () => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  mount(FIXTURES.aiRun!);
  await screen.findByRole("banner");
  expect(screen.queryByRole("button", { name: "AI 창 닫기" })).toBeNull();
  vi.restoreAllMocks();
});

it("진행 중에는 프리셋과 전체 단계가 펼쳐져 있고 본문에 요청과 기록이 보인다", async () => {
  mount(FIXTURES.aiRun!);
  const head = await screen.findByRole("banner");
  expect(within(head).getByText(FIXTURES.aiRun!.cubes[1]!.ai!.name)).toBeTruthy();
  expect(screen.getByRole("heading", { name: FIXTURES.aiRun!.cubes[1]!.ai!.task })).toBeTruthy();
  expect(screen.getByRole("list", { name: "과정" }).closest("details")).toBeNull();
  expect(within(head).getByText(/설계 · 진행 중/)).toBeTruthy();
  const procedure = within(head).getByText("절차 보기");
  expect(procedure.closest("details")!.open).toBe(false);
  fireEvent.click(procedure);
  expect(procedure.closest("details")!.open).toBe(true);
  expect(within(head).getByText("큐브 B, 전체 과정, 화면 오른쪽 위 칸")).toBeTruthy();
  expect(screen.queryByText("작업 기록")).toBeNull();
  expect(screen.queryByText("이전 작업 기록")).toBeNull();
});

it("과정 줄에서 범위 밖 과정은 aria-disabled", async () => {
  mount(); // 기획만
  const list = await screen.findByRole("list", { name: "과정" });
  const items = within(list).getAllByRole("listitem");
  expect(items.length).toBeGreaterThan(1);
  expect(items[0]!.getAttribute("aria-disabled")).toBeNull();
  expect(items[0]!.getAttribute("aria-current")).toBe("step");
  for (const li of items.slice(1)) expect(li.getAttribute("aria-disabled")).toBe("true");
});

it("ready: 안내와 할 일 목록, 입력칸 줄", async () => {
  mount();
  expect(await screen.findByRole("heading", { name: "어떤 작업을 맡길까요?" })).toBeTruthy();
  fireEvent.click(screen.getByText("절차 보기"));
  expect(screen.getByRole("heading", { name: "기획에서 맡기는 일" })).toBeTruthy();
  expect(document.querySelectorAll(".aitasks li").length).toBeGreaterThan(0);
  expect(screen.getByRole("combobox", { name: "이번 작업 모델" })).toBeTruthy();
  expect(screen.getByText("생각 세기 Medium · 기본")).toBeTruthy();
  expect(screen.getByText("읽기만 해요")).toBeTruthy();
  expect(screen.getByRole("button", { name: "cube-space 폴더" })).toBeTruthy();
});

it("보내기 단추로 startAi를 부르고 글을 비운다", async () => {
  const { spies } = mount();
  const t = await box();
  fireEvent.change(t, { target: { value: "비밀번호 보기" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  await waitFor(() => expect(spies.startAi).toHaveBeenCalledWith(1, "비밀번호 보기", undefined, undefined, null));
  await waitFor(() => expect(t.value).toBe(""));
});

it("고르고 끌어놓은 파일 중 뺀 파일을 제외하고 보낸다. 거절 뒤에도 글과 파일이 남는다", async () => {
  const { spies } = mount();
  const t = await box();
  const picker = screen.getByLabelText("첨부할 파일 선택");
  fireEvent.change(picker, { target: { files: [new File(["one"], "첫째.txt"), new File(["two"], "둘째.txt")] } });
  fireEvent.drop(t, { dataTransfer: { files: [new File(["three"], "셋째.txt")] } });
  fireEvent.click(screen.getByRole("button", { name: "둘째.txt 첨부 삭제" }));
  fireEvent.change(t, { target: { value: "비교해 줘" } });
  spies.startAi.mockRejectedValueOnce(new Error("다시 시도"));
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  expect((await screen.findByRole("alert")).textContent).toBe("다시 시도");
  expect(t.value).toBe("비교해 줘");
  expect(screen.getByRole("button", { name: "셋째.txt 첨부 삭제" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  await waitFor(() => expect(t.value).toBe(""));
  expect(screen.queryByRole("button", { name: "셋째.txt 첨부 삭제" })).toBeNull();
  expect(spies.startAi).toHaveBeenLastCalledWith(
    1,
    "비교해 줘",
    undefined,
    [
      { name: "첫째.txt", base64: "b25l" },
      { name: "셋째.txt", base64: "dGhyZWU=" },
    ],
    null,
  );
});

it("Enter는 보내고 Shift+Enter는 보내지 않고 한글 조합 중 Enter도 보내지 않는다", async () => {
  const { spies } = mount();
  const t = await box();
  fireEvent.change(t, { target: { value: "가나" } });
  fireEvent.keyDown(t, { key: "Enter", shiftKey: true });
  fireEvent.keyDown(t, { key: "Enter", isComposing: true });
  fireEvent.keyDown(t, { key: "Enter", keyCode: 229 });
  expect(spies.startAi).not.toHaveBeenCalled();
  fireEvent.keyDown(t, { key: "Enter" });
  await waitFor(() => expect(spies.startAi).toHaveBeenCalledWith(1, "가나", undefined, undefined, null));
});

it("거절되면 이유를 입력칸 위에 한 줄로 보이고 글은 남긴다", async () => {
  const s = structuredClone(OK);
  s.settings.prefs.workDir = "";
  mount(s);
  const t = await box();
  fireEvent.change(t, { target: { value: "일" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  expect((await screen.findByRole("alert")).textContent).toBe("작업 폴더를 골라 주세요");
  expect(t.value).toBe("일");
  expect(screen.getByRole("button", { name: "작업 폴더 고르기" })).toBeTruthy();
});

it("ask: 물음과 설명, 예 · 아니오, 안내. 입력칸 자리는 카드가 대신한다", async () => {
  const { spies } = mount(FIXTURES.ask!);
  const group = await screen.findByRole("group", { name: "GPT의 물음" });
  expect(within(group).getByText("파일을 고쳐도 될까요?")).toBeTruthy();
  expect(within(group).getByText(/구현: /)).toBeTruthy();
  expect(within(group).getByText("큐브를 두드려도 돼요. 점 하나는 한 번, 둘은 두 번")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "보내기" })).toBeNull();
  expect(screen.queryByRole("textbox", { name: /^(이번에 할 일|이어서 시킬 일)$/ })).toBeNull();
  expect(spies.startAi).not.toHaveBeenCalled();
  fireEvent.click(within(group).getByRole("button", { name: "아니오" }));
  expect(spies.answerAi).toHaveBeenCalledWith(1, false, {
    runId: FIXTURES.ask!.cubes[1]!.ai!.id ?? null,
    at: 0,
    kind: "write",
  });
});

it("승인 버튼은 표시한 질문 정보를 한 번만 보내고 응답을 기다린다", async () => {
  const s = structuredClone(FIXTURES.ask!);
  s.cubes[1]!.ai!.id = "run-1";
  const { spies } = mount(s);
  spies.answerAi.mockImplementation(() => new Promise<void>(() => {}));
  const yes = await screen.findByRole("button", { name: "예, 고쳐도 돼요" });
  fireEvent.click(yes);
  fireEvent.click(yes);
  expect(spies.answerAi).toHaveBeenCalledOnce();
  expect(spies.answerAi).toHaveBeenCalledWith(1, true, { runId: "run-1", at: 0, kind: "write" });
  expect((screen.getByRole("button", { name: "아니오" }) as HTMLButtonElement).disabled).toBe(true);
});

it("run: 보내기 자리가 멈추기이고 누르면 stopAi", async () => {
  const { spies } = mount(FIXTURES.aiRun!);
  expect(screen.queryByRole("button", { name: "보내기" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "멈추기" }));
  expect(spies.stopAi).toHaveBeenCalledWith(1);
});

it("done · fail은 이어서 시킬 수 있다고 알린다", async () => {
  mount(FIXTURES.aiDone!);
  expect(await screen.findByText("이어서 시킬 일을 적어 주세요.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "보내기" })).toBeTruthy();
  cleanup();
  mount(FIXTURES.aiFail!);
  expect(await screen.findByText("일하다 멈췄어요. 이어서 시킬 일을 적어 주세요.")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toBe("Codex가 꺼졌어요");
});

// B가 u1 전체 과정을 마지막 과정(검토, 읽기 · 스킬 없음)까지 끝냈다. 기획에는 스킬 하나를 단다
function finishedAll(fn: (s: Snapshot) => void = () => {}): Snapshot {
  const s = structuredClone(OK);
  const b = s.cubes[1]!;
  s.usages.find((u) => u.id === "u1")!.stages[0]!.skills = [s.skills[0]!.id];
  b.settings[0] = { usage: "u1", stage: "all" };
  b.current = 0;
  startAi(s, b, "일");
  b.ai!.at = b.ai!.stages.length - 1;
  b.ai!.phase = "done";
  fn(s);
  return s;
}

it("끝난 뒤 입력칸 줄은 다음 작업: 지금 줄이 다른 프리셋이면 그 첫 과정의 권한과 스킬", async () => {
  mount(finishedAll((s) => (s.cubes[1]!.settings = [{ usage: "u3", stage: "implement" }]))); // u3 구현만: 쓰기, 스킬 하나
  expect(await screen.findByText("이어서 시킬 일을 적어 주세요.")).toBeTruthy();
  expect(screen.getByText("웹 앱 개발")).toBeTruthy(); // 머리는 끝난 작업의 것
  expect(screen.getByText("파일을 고쳐요")).toBeTruthy();
  expect(screen.queryByText("읽기만 해요")).toBeNull();
  expect(screen.getByRole("button", { name: /스킬 1개/ })).toBeTruthy();
});

it("같은 프리셋으로 마지막 과정까지 끝났으면 입력칸 줄은 첫 과정(기획)의 스킬", async () => {
  mount(finishedAll());
  expect(await screen.findByText("읽기만 해요")).toBeTruthy();
  expect(screen.getByRole("button", { name: /스킬 1개/ })).toBeTruthy();
});

it("끝난 작업이 있고 지금 줄이 없으면 보내기가 잠기고 입력칸 줄에 프리셋이 없다고 보인다", async () => {
  const { spies } = mount(finishedAll((s) => (s.cubes[1]!.settings = [])));
  expect(await screen.findByText("이어서 시킬 일을 적어 주세요.")).toBeTruthy();
  expect(screen.getByText("큐브에 담은 프리셋이 없어요")).toBeTruthy();
  expect(screen.queryByText("읽기만 해요")).toBeNull();
  expect(screen.queryByText("파일을 고쳐요")).toBeNull();
  const send = screen.getByRole("button", { name: "보내기" }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  const t = await box();
  fireEvent.change(t, { target: { value: "일" } });
  fireEvent.keyDown(t, { key: "Enter" });
  fireEvent.click(send);
  expect(spies.startAi).not.toHaveBeenCalled();
});

it("halt: 멈췄다고 알린다", async () => {
  const s = structuredClone(FIXTURES.aiRun!);
  s.cubes[1]!.ai!.phase = "halt";
  mount(s);
  expect(await screen.findByText("멈췄어요. 여기까지 한 일은 남아 있어요.")).toBeTruthy();
});

it("noAccount · noCodex · noPreset: 안내와 단추, 입력칸 없음", async () => {
  let m = mount(FIXTURES.noAccount!);
  expect(await screen.findByText("ChatGPT 계정을 연결해 주세요")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "설정 열기" }));
  expect(m.shell.openMain).toHaveBeenCalledWith("/settings?group=ai");
  expect(screen.queryByRole("textbox")).toBeNull();
  cleanup();

  m = mount(FIXTURES.noCodex!);
  expect(await screen.findByText("이 PC에 Codex가 없어요")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "설정 열기" }));
  expect(m.shell.openMain).toHaveBeenCalledWith("/settings?group=ai");
  expect(screen.queryByRole("textbox")).toBeNull();
  cleanup();

  const s = structuredClone(OK);
  s.cubes[1]!.settings = [];
  m = mount(s);
  expect(await screen.findByText("큐브에 담은 프리셋이 없어요")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "프리셋 열기" }));
  expect(m.shell.openMain).toHaveBeenCalledWith("/presets");
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("세기 표지: 고치는 중이면 aria-current와 안내", async () => {
  const s = structuredClone(OK);
  s.cubes[1]!.effort = 2;
  s.cubes[1]!.effortEdit = true;
  mount(s);
  const tag = (await screen.findByText("생각 세기 High · 기본")).closest(".tag")!;
  expect(tag.getAttribute("aria-current")).toBe("true");
  expect(screen.getByText("다이얼로 바꿔요")).toBeTruthy();
});

it("쓰기 과정이면 파일을 고쳐요", async () => {
  mount(FIXTURES.ask!);
  expect(await screen.findByText("파일을 고쳐요")).toBeTruthy();
});

it("폴더 단추: 고르면 setPrefs, 그만두면(null) 부르지 않는다", async () => {
  const a = mount(OK, shellMock("/Users/me/other-proj"));
  fireEvent.click(await screen.findByRole("button", { name: "cube-space 폴더" }));
  await waitFor(() => expect(a.spies.setPrefs).toHaveBeenCalledWith({ workDir: "/Users/me/other-proj" }));
  await screen.findByRole("button", { name: "other-proj 폴더" });
  cleanup();
  const b = mount(OK, shellMock(null));
  fireEvent.click(await screen.findByRole("button", { name: "cube-space 폴더" }));
  await waitFor(() => expect(b.shell.pickFolder).toHaveBeenCalled());
  expect(b.spies.setPrefs).not.toHaveBeenCalled();
});

it("일하는 동안(run · ask)은 폴더 단추가 잠기고 작업의 폴더(cube-space)를 보인다", async () => {
  const s = structuredClone(FIXTURES.aiRun!);
  s.settings.prefs.workDir = "/Users/me/other-proj";
  const m = mount(s);
  const btn = (await screen.findByRole("button", { name: "cube-space 폴더" })) as HTMLButtonElement;
  expect(btn.disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "other-proj 폴더" })).toBeNull();
  fireEvent.click(btn);
  expect(m.shell.pickFolder).not.toHaveBeenCalled();
  cleanup();
  // 묻는 동안은 입력칸 대신 카드가 작업의 폴더를 보인다
  const a = structuredClone(FIXTURES.ask!);
  a.settings.prefs.workDir = "/Users/me/other-proj";
  mount(a);
  expect(await screen.findByText(/cube-space 폴더 안에서만/)).toBeTruthy();
  expect(screen.queryByText(/other-proj/)).toBeNull();
});

it("끝난 뒤에는 폴더 단추가 다음 작업이 쓸 설정의 폴더를 보이고, 고르면 바로 그 폴더를 보인다", async () => {
  const s = structuredClone(FIXTURES.aiDone!); // 작업의 폴더는 cube-space
  s.settings.prefs.workDir = "/Users/me/other-proj";
  const m = mount(s, shellMock("/Users/me/third"));
  const btn = (await screen.findByRole("button", { name: "other-proj 폴더" })) as HTMLButtonElement;
  expect(btn.disabled).toBe(false);
  expect(screen.queryByRole("button", { name: "cube-space 폴더" })).toBeNull();
  fireEvent.click(btn);
  await waitFor(() => expect(m.spies.setPrefs).toHaveBeenCalledWith({ workDir: "/Users/me/third" }));
  expect(await screen.findByRole("button", { name: "third 폴더" })).toBeTruthy();
});

it("스냅샷이 20번 밀려 와도 입력칸의 글과 초점이 남는다", async () => {
  const { push } = mount();
  const t = await box();
  t.focus();
  fireEvent.change(t, { target: { value: "치는 중" } });
  t.setSelectionRange(2, 2);
  for (let i = 0; i < 20; i++) act(() => push(structuredClone(OK)));
  const after = screen.getByRole("textbox", { name: "이번에 할 일" }) as HTMLTextAreaElement;
  expect(after).toBe(t);
  expect(after.value).toBe("치는 중");
  expect(document.activeElement).toBe(after);
  expect(after.selectionStart).toBe(2);
});

it("첨부를 읽는 동안 Enter와 보내기를 연달아 눌러도 한 번만 전송한다", async () => {
  const { spies } = mount();
  const t = await box();
  fireEvent.drop(t, { dataTransfer: { files: [new File(["content"], "문서.txt")] } });
  fireEvent.change(t, { target: { value: "읽어 줘" } });
  const send = screen.getByRole("button", { name: "보내기" });
  act(() => {
    fireEvent.keyDown(t, { key: "Enter" });
    fireEvent.click(send);
  });
  await waitFor(() => expect(t.value).toBe(""));
  expect(spies.startAi).toHaveBeenCalledTimes(1);
});

it("보내는 중에 Enter를 또 눌러도 startAi는 한 번만 부른다", async () => {
  const { spies } = mount();
  const t = await box();
  fireEvent.change(t, { target: { value: "일" } });
  fireEvent.keyDown(t, { key: "Enter" });
  fireEvent.keyDown(t, { key: "Enter" });
  await waitFor(() => expect(t.value).toBe(""));
  expect(spies.startAi).toHaveBeenCalledTimes(1);
});

it("모델 변경 후 지원하는 세기만 골라 이번 작업에 전달하고 다음 입력은 기본값으로 돌아온다", async () => {
  const { spies } = mount();
  await screen.findByRole("option", { name: "빠른 미리보기 모델" });
  const model = screen.getByRole("combobox", { name: "이번 작업 모델" }) as HTMLSelectElement;
  const effort = screen.getByRole("combobox", { name: "이번 작업 생각 세기" }) as HTMLSelectElement;
  fireEvent.change(model, { target: { value: "preview-fast" } });
  expect(Array.from(effort.options, (o) => o.value)).toEqual(["", "low", "medium"]);
  fireEvent.change(effort, { target: { value: "medium" } });
  fireEvent.change(await box(), { target: { value: "로그인 화면 검토" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  await waitFor(() =>
    expect(spies.startAi).toHaveBeenCalledWith(
      1,
      "로그인 화면 검토",
      { model: "preview-fast", effort: "medium" },
      undefined,
      null,
    ),
  );
  expect(screen.getByRole("heading", { name: "로그인 화면 검토" })).toBeTruthy();
  expect(model.disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "멈추기" }));
  await waitFor(() => expect(model.value).toBe(""));
  expect(effort.value).toBe("");
});

it("과정에 모델 · 세기가 있으면 그 값을 보이고, 고르면 고른 값을 전달한다", async () => {
  const s = structuredClone(OK);
  const set = s.cubes[1]!.settings[s.cubes[1]!.current]!;
  const u = s.usages.find((x) => x.id === set.usage)!;
  const first = set.stage === "all" ? u.stages[0]! : u.stages.find((x) => x.key === set.stage)!;
  first.model = "preview-fast";
  first.effort = "low";
  const { spies } = mount(s);
  await screen.findByRole("option", { name: "빠른 미리보기 모델" });
  const model = screen.getByRole("combobox", { name: "이번 작업 모델" }) as HTMLSelectElement;
  const effort = screen.getByRole("combobox", { name: "이번 작업 생각 세기" }) as HTMLSelectElement;
  expect(model.value).toBe("preview-fast");
  expect(effort.value).toBe("low");
  fireEvent.change(effort, { target: { value: "medium" } });
  fireEvent.change(await box(), { target: { value: "일" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  await waitFor(() =>
    expect(spies.startAi).toHaveBeenCalledWith(1, "일", { model: "preview-fast", effort: "medium" }, undefined, null),
  );
});

it("실행창이 저장한 테마와 다른 창에서 바꾼 시스템 설정을 따른다", async () => {
  try {
    localStorage.setItem("cs-theme", "dark");
    mount();
    await box();
    expect(document.documentElement.dataset.theme).toBe("dark");
    act(() => {
      localStorage.removeItem("cs-theme");
      window.dispatchEvent(new StorageEvent("storage", { key: "cs-theme" }));
    });
    expect(document.documentElement.dataset.theme).toBeUndefined();
  } finally {
    localStorage.removeItem("cs-theme");
    delete document.documentElement.dataset.theme;
  }
});

it("전체 과정을 보낼 때 단계마다 확인을 고를 수 있다", async () => {
  const s = structuredClone(OK);
  s.cubes[1]!.settings = [{ usage: "u1", stage: "all" }];
  s.cubes[1]!.current = 0;
  const { api } = mount(s);
  const choice = await screen.findByRole("combobox", { name: "전체 과정 진행 방식" });
  fireEvent.change(choice, { target: { value: "review" } });
  fireEvent.change(await box(), { target: { value: "검토할 일" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  await waitFor(async () => expect((await api.getSnapshot()).cubes[1]!.ai?.progression).toBe("review"));
});

it("질문의 첨부는 실행이 끝나도 해당 질문에 보내고 접수 실패 뒤 다시 시도한다", async () => {
  const s = structuredClone(FIXTURES.aiRun!);
  const { api, push, spies } = mount(s);
  const ask = vi.spyOn(api, "askAi").mockRejectedValueOnce(new Error("첨부를 준비하지 못했어요."));
  const t = await box();
  fireEvent.change(screen.getByLabelText("첨부할 파일 선택"), { target: { files: [new File(["one"], "도면.txt")] } });
  fireEvent.drop(t, { dataTransfer: { files: [new File(["drop"], "빼기.txt")] } });
  fireEvent.click(screen.getByRole("button", { name: "빼기.txt 첨부 삭제" }));
  const ended = structuredClone(s);
  ended.cubes[1]!.ai!.phase = "done";
  act(() => push(ended));
  fireEvent.change(t, { target: { value: "/btw 이 자료는?" } });
  fireEvent.keyDown(t, { key: "Enter" });
  expect((await screen.findByRole("alert")).textContent).toBe("첨부를 준비하지 못했어요.");
  expect(t.value).toBe("/btw 이 자료는?");
  expect(screen.getByRole("button", { name: "도면.txt 첨부 삭제" })).toBeTruthy();
  fireEvent.keyDown(t, { key: "Enter" });
  await waitFor(() => expect(t.value).toBe(""));
  expect(ask).toHaveBeenLastCalledWith(1, s.cubes[1]!.ai!.id, "이 자료는?", [{ name: "도면.txt", base64: "b25l" }]);
  expect(await screen.findByText("질문 첨부 · 도면.txt")).toBeTruthy();
  expect(spies.startAi).not.toHaveBeenCalled();
});

it("진행 중에 적은 질문은 단계가 끝난 직후 보내도 같은 기록으로 가고 새 작업을 시작하지 않는다", async () => {
  const s = structuredClone(FIXTURES.aiRun!);
  const { api, spies, push } = mount(s);
  const ask = vi.spyOn(api, "askAi");
  const t = await box();
  fireEvent.change(t, { target: { value: "/btw 어떤 자료를 봤어?" } });
  const ended = structuredClone(s);
  ended.cubes[1]!.ai!.phase = "done";
  act(() => push(ended));
  fireEvent.keyDown(t, { key: "Enter" });
  await waitFor(() => expect(ask).toHaveBeenCalledWith(1, s.cubes[1]!.ai!.id, "어떤 자료를 봤어?"));
  expect(spies.startAi).not.toHaveBeenCalled();
  expect(await screen.findByText("어떤 자료를 봤어?")).toBeTruthy();
});

it("실행 중 단계의 상세는 시작 때 정해진 할 일을 보여준다", async () => {
  const s = structuredClone(FIXTURES.aiRun!);
  const run = s.cubes[1]!.ai!;
  run.stages[run.at]!.tasks = ["처음 정한 설계 범위를 확인한다"];
  mount(s);
  fireEvent.click(await screen.findByText("절차 보기"));
  expect(screen.getByText("처음 정한 설계 범위를 확인한다")).toBeTruthy();
});
