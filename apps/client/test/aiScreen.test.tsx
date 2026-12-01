import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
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
const box = () => screen.findByRole("textbox", { name: "이번에 할 일" }) as Promise<HTMLTextAreaElement>;

it("머리에 큐브 글자, 프리셋 이름, 큐브 · 범위 · 칸을 보인다", async () => {
  mount(FIXTURES.aiRun!);
  const head = await screen.findByRole("banner");
  expect(within(head).getByText("B", { selector: ".ct" })).toBeTruthy();
  expect(within(head).getByText("웹 앱 개발")).toBeTruthy();
  expect(within(head).getByText("큐브 B, 전체 과정, 화면 오른쪽 위 칸")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /닫기/ })).toBeNull();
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
  expect(
    await screen.findByText(/‘웹 앱 개발’ 프리셋으로 기획 과정을 맡을게요\. 이번에 할 일을 적어 주세요\./),
  ).toBeTruthy();
  expect(screen.getByRole("heading", { name: "기획에서 맡기는 일" })).toBeTruthy();
  expect(document.querySelectorAll(".aitasks li").length).toBeGreaterThan(0);
  expect(screen.getByText("GPT")).toBeTruthy();
  expect(screen.getByText("생각 세기 보통")).toBeTruthy();
  expect(screen.getByText("읽기만 해요")).toBeTruthy();
  expect(screen.getByRole("button", { name: "cube-space 폴더" })).toBeTruthy();
});

it("보내기 단추로 startAi를 부르고 글을 비운다", async () => {
  const { spies } = mount();
  const t = await box();
  fireEvent.change(t, { target: { value: "비밀번호 보기" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  await waitFor(() => expect(spies.startAi).toHaveBeenCalledWith(1, "비밀번호 보기"));
  await waitFor(() => expect(t.value).toBe(""));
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
  await waitFor(() => expect(spies.startAi).toHaveBeenCalledWith(1, "가나"));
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

it("ask: 물음과 설명, 예 · 아니오, 안내. 보내기 자리는 멈추기", async () => {
  const { spies } = mount(FIXTURES.ask!);
  const group = await screen.findByRole("group", { name: "GPT의 물음" });
  expect(within(group).getByText("파일을 고쳐도 될까요?")).toBeTruthy();
  expect(within(group).getByText(/구현: /)).toBeTruthy();
  expect(within(group).getByText("큐브를 한 번 두드리면 예, 두 번 두드리면 아니오예요.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "보내기" })).toBeNull();
  fireEvent.keyDown(await box(), { key: "Enter" });
  expect(spies.startAi).not.toHaveBeenCalled();
  fireEvent.click(within(group).getByRole("button", { name: "아니오" }));
  expect(spies.answerAi).toHaveBeenCalledWith(1, false);
});

it("ask의 예는 answerAi(slot, true)", async () => {
  const { spies } = mount(FIXTURES.ask!);
  fireEvent.click(await screen.findByRole("button", { name: "예" }));
  expect(spies.answerAi).toHaveBeenCalledWith(1, true);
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
  const tag = (await screen.findByText("생각 세기 높음")).closest(".tag")!;
  expect(tag.getAttribute("aria-current")).toBe("true");
  expect(within(tag as HTMLElement).getByText("다이얼로 바꿔요")).toBeTruthy();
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

it("일하는 동안(run · ask)은 폴더 단추가 잠기고 작업의 폴더를 보인다. 끝나면 다시 누를 수 있다", async () => {
  for (const name of ["aiRun", "ask"]) {
    const s = structuredClone(FIXTURES[name]!);
    s.settings.prefs.workDir = "/Users/me/other-proj";
    const m = mount(s);
    const btn = (await screen.findByRole("button", { name: "cube-space 폴더" })) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(m.shell.pickFolder).not.toHaveBeenCalled();
    cleanup();
  }
  const m = mount(FIXTURES.aiDone!);
  const btn = (await screen.findByRole("button", { name: "cube-space 폴더" })) as HTMLButtonElement;
  expect(btn.disabled).toBe(false);
  fireEvent.click(btn);
  await waitFor(() => expect(m.spies.setPrefs).toHaveBeenCalledWith({ workDir: "/Users/me/other-proj" }));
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

it("보내는 중에 Enter를 또 눌러도 startAi는 한 번만 부른다", async () => {
  const { spies } = mount();
  const t = await box();
  fireEvent.change(t, { target: { value: "일" } });
  fireEvent.keyDown(t, { key: "Enter" });
  fireEvent.keyDown(t, { key: "Enter" });
  await waitFor(() => expect(t.value).toBe(""));
  expect(spies.startAi).toHaveBeenCalledTimes(1);
});
