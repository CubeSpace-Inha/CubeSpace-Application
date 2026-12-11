import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import type { ShellApi } from "../src/shell";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

afterEach(cleanup);

function Where() {
  const l = useLocation();
  return <output aria-label="경로">{l.pathname + l.search}</output>;
}

function renderNow(scn: string | Snapshot) {
  const fake = createFakeApi(typeof scn === "string" ? FIXTURES[scn]! : scn);
  render(
    <MemoryRouter initialEntries={["/home?view=desk"]}>
      <App api={fake.api} />
      <Where />
    </MemoryRouter>,
  );
  return fake.api;
}
// 책상 판의 큐브 단추(연결 줄의 칸과 이름표가 같아서 판 안에서 찾는다)
const cubeButton = async (name: string) =>
  within(await screen.findByRole("region", { name: "책상" })).getByRole("button", {
    name: new RegExp(`^큐브 ${name}, `),
  });
const dialog = () => screen.getByRole("dialog", { name: "장치 정보" });

it("화면 하단 큐브의 정보 창은 위에 열리고 스크롤하면 큐브 자리를 다시 따른다", async () => {
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <App api={createFakeApi(FIXTURES.good!).api} />
    </MemoryRouter>,
  );
  const cube = await screen.findByRole("button", { name: /^큐브 F,/ });
  const bounds = new DOMRect(0, 0, 1100, 560);
  vi.spyOn(cube.closest(".app")!, "getBoundingClientRect").mockReturnValue(bounds);
  vi.spyOn(cube.closest(".home")!, "getBoundingClientRect").mockReturnValue(bounds);
  const anchor = vi.spyOn(cube, "getBoundingClientRect").mockReturnValue(new DOMRect(600, 340, 100, 160));
  using height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get");
  height.mockReturnValue(264);
  fireEvent.click(cube);
  expect(dialog().style.top).toBe("66px");
  expect(dialog().dataset.side).toBe("above");
  anchor.mockReturnValue(new DOMRect(600, 40, 100, 160));
  fireEvent.scroll(cube.closest(".view")!);
  expect(dialog().style.top).toBe("210px");
  expect(dialog().dataset.side).toBe("below");
});

it("큐브를 누르면 모드 두 줄과 배정된 프리셋이 뜬다", async () => {
  renderNow("good");
  fireEvent.click(await cubeButton("B"));
  const pop = dialog();
  const modes = within(pop).getAllByRole("radio");
  expect(modes.map((m) => m.getAttribute("aria-checked"))).toEqual(["false", "true"]); // 창, AI
  expect(within(pop).getByText("웹 앱 개발")).toBeTruthy();
  expect(within(pop).queryByText("버그 고치기")).toBeNull();
  // AI 모드 큐브: 누를 수 있는 것은 모드 두 줄 · 깜빡이기 · 프리셋 변경 · 닫기뿐이다(창 변경은 창 모드에서만)
  expect(
    within(pop)
      .getAllByRole("button")
      .map((b) => b.textContent || b.getAttribute("aria-label")),
  ).toEqual(["닫기", "깜빡이기", "프리셋 변경"]);
});

it("창 모드 큐브는 창 변경으로 오른쪽에 창 목록을 열고, 고르면 그 창으로 바꾼다", async () => {
  const api = renderNow("good");
  const set = vi.spyOn(api, "setCubeWindow");
  fireEvent.click(await cubeButton("A"));
  fireEvent.click(within(dialog()).getByRole("button", { name: "창 변경" }));
  const bar = screen.getByRole("complementary", { name: "큐브 A 창 변경" });
  // 큐브를 돌릴 때와 같은 후보(다른 큐브의 창은 없다) + 묶지 않음. 지금 창이 표시된다
  const rows = within(bar)
    .getAllByRole("button")
    .filter((b) => b.textContent !== "취소");
  expect(rows.map((b) => b.querySelector("b")?.textContent)).toEqual([
    "cube-space",
    "발표 연습 영상",
    "중간 발표",
    "다운로드",
    "할 일",
    "묶지 않음",
  ]);
  expect(rows[0]!.getAttribute("aria-current")).toBe("true");
  fireEvent.click(within(bar).getByRole("button", { name: /중간 발표/ }));
  await waitFor(() => expect(set).toHaveBeenCalledWith(0, "w5"));
  expect(await screen.findByText("큐브 A의 창을 중간 발표(으)로 바꿨어요")).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "큐브 A 창 변경" })).toBeNull());
  expect((await api.getSnapshot()).cubes[0]!.window).toBe("w5");
});

it("창 변경 목록은 취소 · Esc로 닫는다", async () => {
  renderNow("good");
  fireEvent.click(await cubeButton("A"));
  fireEvent.click(within(dialog()).getByRole("button", { name: "창 변경" }));
  fireEvent.click(within(screen.getByRole("complementary", { name: "큐브 A 창 변경" })).getByText("취소"));
  expect(screen.queryByRole("complementary", { name: "큐브 A 창 변경" })).toBeNull();
  fireEvent.click(await cubeButton("A"));
  fireEvent.click(within(dialog()).getByRole("button", { name: "창 변경" }));
  fireEvent.keyDown(screen.getByRole("complementary", { name: "큐브 A 창 변경" }), { key: "Escape" });
  expect(screen.queryByRole("complementary", { name: "큐브 A 창 변경" })).toBeNull();
});

it("전환 목록이 하나뿐인 큐브에는 나머지 줄 설명이 없다", async () => {
  renderNow("good");
  fireEvent.click(await cubeButton("F"));
  const pop = dialog();
  expect(within(pop).getAllByRole("radio")).toHaveLength(2);
  expect(within(pop).queryByText(/AI 줄 아래는/)).toBeNull();
  expect(pop.querySelectorAll(".mrow.sub")).toHaveLength(0);
});

it("모드 줄을 누르면 setMode를 부른다", async () => {
  const api = renderNow("good");
  const spy = vi.spyOn(api, "setMode");
  fireEvent.click(await cubeButton("B"));
  fireEvent.click(within(dialog()).getAllByRole("radio")[0]!); // 창 줄
  expect(spy).toHaveBeenCalledWith(1, "window");
  await waitFor(() =>
    expect(
      within(dialog())
        .getAllByRole("radio")
        .map((m) => m.getAttribute("aria-checked")),
    ).toEqual(["true", "false"]),
  );
});

it("모드를 바꾸지 못하면 거절 이유의 글만 알린다", async () => {
  const api = renderNow("good");
  vi.spyOn(api, "setMode").mockRejectedValue(new Error("슬롯 1에 큐브 없음"));
  fireEvent.click(await cubeButton("B"));
  fireEvent.click(within(dialog()).getAllByRole("radio")[0]!); // 창 줄
  expect(await screen.findByText("슬롯 1에 큐브 없음")).toBeTruthy();
  expect(screen.queryByText(/^Error:/)).toBeNull();
});

it("깜빡이기가 되면 알리고 그림이 깜빡이며, 끊긴 큐브는 까닭을 알린다", async () => {
  renderNow("good");
  fireEvent.click(await cubeButton("C"));
  fireEvent.click(within(dialog()).getByRole("button", { name: "깜빡이기" }));
  expect(await screen.findByText("큐브 C의 윗면이 깜빡여요")).toBeTruthy();
  expect((await cubeButton("C")).classList.contains("find")).toBe(true);
  cleanup();

  renderNow("lost");
  fireEvent.click(await cubeButton("F"));
  fireEvent.click(within(dialog()).getByRole("button", { name: "깜빡이기" }));
  expect(await screen.findByText("큐브 F와 연결이 끊겨 있어 찾을 수 없어요")).toBeTruthy();
  expect((await cubeButton("F")).classList.contains("find")).toBe(false);
});

it("큐브를 두 번 누르면 정보 창 없이 바로 깜빡인다(설정의 깜빡이기와 같다)", async () => {
  const api = renderNow("good");
  const find = vi.spyOn(api, "findCube");
  const cube = await cubeButton("C");
  // 브라우저는 두 번 누르기에 click 두 번 뒤 dblclick을 보낸다
  fireEvent.click(cube);
  fireEvent.click(cube);
  fireEvent.doubleClick(cube);
  expect(find).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("큐브 C의 윗면이 깜빡여요")).toBeTruthy();
  expect((await cubeButton("C")).classList.contains("find")).toBe(true);
  expect(screen.queryByRole("dialog", { name: "장치 정보" })).toBeNull();
});

it.each(["A", "B"])("홈에서 큐브 %s의 모드를 유지하고 오른쪽에서 프리셋을 변경한다", async (name) => {
  const api = renderNow("good");
  const before = (await api.getSnapshot()).cubes.find((c) => c.name === name)!;
  const existingList = await screen.findByRole("complementary", { name: "프리셋" });
  fireEvent.click(await cubeButton(name));
  fireEvent.click(within(dialog()).getByRole("button", { name: "프리셋 변경" }));
  const picker = screen.getByRole("complementary", { name: `큐브 ${name} 프리셋 변경` });
  expect(picker).toBe(existingList);
  expect(within(picker).queryByRole("heading")).toBeNull();
  expect(document.activeElement?.hasAttribute("data-preset")).toBe(true);
  expect(within(picker).queryByText(/선택하세요/)).toBeNull();
  expect(within(picker).getByText("보관함")).toBeTruthy();
  const preset = within(picker).getByRole("button", { name: /^발표 자료 프리셋/ });
  fireEvent.click(preset);
  expect(preset.getAttribute("aria-expanded")).toBe("true");
  expect((await api.getSnapshot()).cubes.find((c) => c.name === name)).toEqual(before);
  fireEvent.click(within(picker).getByRole("button", { name: name === "A" ? "전체 과정" : "자료 조사" }));
  await screen.findByRole("complementary", { name: "프리셋" });
  expect(within(picker).queryByRole("button", { name: "취소" })).toBeNull();
  const after = (await api.getSnapshot()).cubes.find((c) => c.name === name)!;
  expect(
    screen.getByText(`큐브 ${name}에 ‘발표 자료’ 적용 · ${name === "A" ? "전체 과정" : "자료 조사"}`),
  ).toBeTruthy();
  expect(after.mode).toBe(before.mode);
  expect(after.window).toBe(before.window);
  expect(after.settings).toEqual([{ usage: "u4", stage: name === "A" ? "all" : "research" }]);
  expect(screen.getByLabelText("경로").textContent).toBe("/home?view=desk");
});

it("프리셋 변경이 실패하면 펼친 단계에서 다시 시도한다", async () => {
  const api = renderNow("good");
  const pick = vi.spyOn(api, "selectCubePreset").mockRejectedValueOnce(new Error("선택할 수 없어요"));
  fireEvent.click(await cubeButton("B"));
  fireEvent.click(within(dialog()).getByRole("button", { name: "프리셋 변경" }));
  const list = screen.getByRole("complementary", { name: "큐브 B 프리셋 변경" });
  fireEvent.click(within(list).getByRole("button", { name: /^발표 자료 프리셋/ }));
  const stage = within(list).getByRole("button", { name: "자료 조사" });
  fireEvent.click(stage);
  await screen.findByText("선택할 수 없어요");
  fireEvent.click(stage);
  await screen.findByRole("complementary", { name: "프리셋" });
  expect(pick).toHaveBeenCalledTimes(2);
  expect((await api.getSnapshot()).cubes[1]!.settings).toEqual([{ usage: "u4", stage: "research" }]);
});

it.each(["Escape", "취소"])("%s로 취소하면 기존 범위와 큐브 초점을 유지한다", async (cancel) => {
  const api = renderNow("good");
  fireEvent.click(await cubeButton("B"));
  fireEvent.click(within(dialog()).getByRole("button", { name: "프리셋 변경" }));
  const picker = screen.getByRole("complementary", { name: "큐브 B 프리셋 변경" });
  const preset = within(picker).getByRole("button", { name: /^웹 앱 개발 프리셋/ });
  fireEvent.click(preset);
  const current = within(picker).getByRole("button", { name: "기획", pressed: true });
  expect(document.activeElement).toBe(current);
  if (cancel === "Escape") fireEvent.keyDown(current, { key: "Escape" });
  else fireEvent.click(within(picker).getByRole("button", { name: "취소" }));
  expect(screen.getByRole("complementary", { name: "프리셋" })).toBeTruthy();
  expect(document.activeElement?.getAttribute("data-cube")).toBe("B");
  expect((await api.getSnapshot()).cubes[1]!.settings).toEqual([{ usage: "u1", stage: "plan" }]);
});

it("PC를 누르면 열린 창 목록이 보기만으로 뜬다", async () => {
  renderNow("good");
  fireEvent.click(await screen.findByRole("button", { name: "이 PC" }));
  const pop = dialog();
  expect(within(pop).getByText("보기만 해요. 창을 묶고 바꾸는 일은 큐브로 해요.")).toBeTruthy();
  expect(
    within(pop)
      .queryAllByRole("button")
      .map((b) => b.getAttribute("aria-label")),
  ).toEqual(["닫기"]);
  expect(within(pop).getByText("열린 창 8개 가운데 2개를 큐브가 맡았어요")).toBeTruthy();
  // 맡은 창이 먼저, 옮길 수 없는 창이 마지막
  const rows = [...pop.querySelectorAll(".wrow")].map((r) => r.querySelector("b")!.textContent);
  expect(rows[0]).toBe("cube-space");
  expect(rows.at(-1)).toBe("작업 관리자");
  expect(within(pop).getByText("옮길 수 없는 창")).toBeTruthy();
  expect(within(pop).getByText("기억 중")).toBeTruthy(); // 도크의 D가 기억하는 Chrome
});

it("패드를 누르면 연결과 센서, 밝기가 뜨고 패드 설정은 설정으로 간다", async () => {
  renderNow("good");
  fireEvent.click(await screen.findByRole("button", { name: "패드, USB 연결됨" }));
  const pop = dialog();
  expect(within(pop).getByText("USB로 PC에 연결됨")).toBeTruthy();
  expect(within(pop).getByText("큐브 연결").nextElementSibling!.textContent).toBe("6 / 6");
  expect(within(pop).getByText("모두 정상")).toBeTruthy();
  expect(within(pop).getByText("24 × 16칸, 밝기 20%")).toBeTruthy();
  fireEvent.click(within(pop).getByRole("button", { name: "패드 설정" }));
  expect(screen.getByLabelText("경로").textContent).toBe("/settings?group=device");
  expect(await screen.findByRole("heading", { level: 3, name: "등록한 큐브" })).toBeTruthy(); // 장치 묶음이 열려 있다
  expect(screen.getByRole("heading", { level: 1, name: "설정" })).toBeTruthy();
});

it("패드 창의 큐브 수와 밝기는 스냅샷을 따른다", async () => {
  renderNow("three");
  fireEvent.click(await screen.findByRole("button", { name: "패드, USB 연결됨" }));
  expect(within(dialog()).getByText("큐브 연결").nextElementSibling!.textContent).toBe("3 / 3");
  cleanup();

  const s = structuredClone(FIXTURES.good!);
  s.settings.prefs.padLed = 40;
  s.pad.badSensors = [4];
  renderNow(s);
  fireEvent.click(await screen.findByRole("button", { name: "패드, USB 연결됨" }));
  expect(within(dialog()).getByText("24 × 16칸, 밝기 40%")).toBeTruthy();
  expect(within(dialog()).getByText("1개 고장")).toBeTruthy();
});

it("창이 떠 있는 동안 새 스냅샷이 와도 같은 큐브의 창이 열려 있고 값만 바뀌며 초점이 그대로다", async () => {
  const fake = createFakeApi(FIXTURES.good!);
  render(
    <MemoryRouter initialEntries={["/home?view=desk"]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  fireEvent.click(await cubeButton("A"));
  const find = within(dialog()).getByRole("button", { name: "깜빡이기" });
  act(() => find.focus());
  expect(document.activeElement).toBe(find);
  const next = structuredClone(FIXTURES.good!);
  next.cubes[0]!.xy = [120, 40];
  next.cubes[0]!.battPct = 55;
  act(() => fake.push(next));
  const pop = dialog();
  expect(within(pop).getByText("큐브 A")).toBeTruthy();
  expect(within(pop).getByText("55%")).toBeTruthy();
  expect(pop.contains(document.activeElement)).toBe(true);
  expect(document.activeElement).toBe(within(pop).getByRole("button", { name: "깜빡이기" }));
});

it("패드가 빠지면 패드 창은 연결 0개와 알 수 없음을 적는다", async () => {
  renderNow("usb");
  fireEvent.click(await screen.findByRole("button", { name: "패드, USB 빠짐" }));
  const pop = dialog();
  expect(within(pop).getByText("USB가 빠져 있어요")).toBeTruthy();
  expect(within(pop).getByText("큐브 연결").nextElementSibling!.textContent).toBe("0 / 6");
  expect(within(pop).getByText("알 수 없음")).toBeTruthy();
});

it("Esc와 바깥을 누르면 닫히고, 연결 줄의 칸을 다시 누르면 닫힌다", async () => {
  renderNow("good");
  const pc = await screen.findByRole("button", { name: "이 PC" });
  fireEvent.click(pc);
  expect(dialog()).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.click(pc);
  fireEvent.click(document.body);
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.click(pc);
  fireEvent.click(within(dialog()).getByText("보기만 해요. 창을 묶고 바꾸는 일은 큐브로 해요.")); // 안쪽은 닫지 않는다
  expect(dialog()).toBeTruthy();
  fireEvent.click(pc);
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.click(pc);
  fireEvent.click(within(dialog()).getByRole("button", { name: "닫기" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("창이 떠 있는 장치에는 sel이 붙는다", async () => {
  renderNow("good");
  fireEvent.click(await cubeButton("A"));
  expect((await cubeButton("A")).classList.contains("sel")).toBe(true);
  expect(document.querySelector('.node[data-dev="A"]')!.classList.contains("sel")).toBe(true);
});

it("큐브에 초점이 가면 말풍선이 뜬다", async () => {
  renderNow("good");
  const a = await cubeButton("A");
  act(() => a.focus());
  const tip = await screen.findByRole("tooltip");
  expect(within(tip).getByText("큐브 A")).toBeTruthy();
  expect(within(tip).getByText("패드 위")).toBeTruthy();
  expect(within(tip).getByText("창")).toBeTruthy();
  expect(within(tip).getByText("cube-space")).toBeTruthy(); // 맡은 창
  expect(within(tip).queryByRole("radio")).toBeNull(); // 보기만 한다
  act(() => a.blur());
  expect(screen.queryByRole("tooltip")).toBeNull();
});

it("큐브에 올린 뒤 130ms가 지나면 말풍선이 뜨고, 그 큐브를 가리키는 칸이 함께 밝아진다", async () => {
  vi.useFakeTimers();
  try {
    renderNow("good");
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
    const desk = screen.getByRole("region", { name: "책상" });
    const b = within(desk).getByRole("button", { name: /^큐브 B, / });
    fireEvent.mouseOver(b);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(b.classList.contains("hot")).toBe(true);
    expect(document.querySelector('.node[data-dev="B"]')!.classList.contains("hot")).toBe(true);
    expect(screen.getByRole("button", { name: /^웹 앱 개발 프리셋/ }).classList.contains("hot")).toBe(true);
    await act(async () => void (await vi.advanceTimersByTimeAsync(130)));
    const tip = screen.getByRole("tooltip");
    expect(within(tip).getByText("웹 앱 개발")).toBeTruthy();
    expect(within(tip).queryByText("버그 고치기")).toBeNull(); // 전환 목록의 나머지 줄은 누른 창에서만
    fireEvent.mouseOut(b, { relatedTarget: document.body });
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(b.classList.contains("hot")).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it("프리셋 선택 중 목록 끝에서 Tab으로 취소에 돌아가고 Esc로 큐브에 복귀한다", async () => {
  renderNow("good");
  fireEvent.click(await cubeButton("B"));
  fireEvent.click(within(dialog()).getByRole("button", { name: "프리셋 변경" }));
  const picker = screen.getByRole("complementary", { name: "큐브 B 프리셋 변경" });
  const cancel = within(picker).getByRole("button", { name: "취소" });
  const last = within(picker).getAllByRole("button").at(-1)!;
  last.focus();
  fireEvent.keyDown(last, { key: "Tab" });
  expect(document.activeElement).toBe(cancel);
  fireEvent.keyDown(cancel, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(last);
  fireEvent.keyDown(last, { key: "Escape" });
  expect(document.activeElement?.getAttribute("data-cube")).toBe("B");
});

// #49 AI 창을 닫으면 다시 열 길이 큐브 들기와 위젯 메뉴뿐이라, 큐브 정보 창에 AI 창 열기를 둔다
function renderWithShell(scn: string | Snapshot) {
  const shell: ShellApi = {
    pickFolder: () => Promise.resolve(null),
    closeAiWindow: () => {},
    openMain: () => Promise.resolve(),
    onGo: () => () => {},
    openAccess: () => Promise.resolve(),
    openLink: () => Promise.resolve(false),
    openAiFile: () => Promise.resolve(),
    openAiWindow: vi.fn(() => Promise.resolve()),
  };
  const fake = createFakeApi(typeof scn === "string" ? FIXTURES[scn]! : scn);
  render(
    <MemoryRouter initialEntries={["/home?view=desk"]}>
      <App api={fake.api} shell={shell} />
    </MemoryRouter>,
  );
  return shell;
}

it("AI 모드 큐브의 정보 창에서 AI 창 열기를 누르면 그 큐브 슬롯의 창을 열고 정보 창을 닫는다", async () => {
  const shell = renderWithShell("good");
  fireEvent.click(await cubeButton("B"));
  fireEvent.click(within(dialog()).getByRole("button", { name: "AI 창 열기" }));
  expect(shell.openAiWindow).toHaveBeenCalledWith(1);
  expect(screen.queryByRole("dialog", { name: "장치 정보" })).toBeNull();
});

it("창 모드 큐브나 패드 밖의 AI 큐브에는 AI 창 열기가 없다", async () => {
  const s = structuredClone(FIXTURES.good!);
  renderWithShell(s);
  fireEvent.click(await cubeButton("A"));
  expect(within(dialog()).queryByRole("button", { name: "AI 창 열기" })).toBeNull();
  cleanup();
  const off = structuredClone(FIXTURES.good!);
  off.cubes.find((c) => c.name === "B")!.xy = null;
  renderWithShell(off);
  fireEvent.click(await cubeButton("B"));
  expect(within(dialog()).queryByRole("button", { name: "AI 창 열기" })).toBeNull();
});

it("정보 창에서 AI 줄을 고르면 AI 창이 보이고, 이미 AI 모드여도 닫아 둔 창이 다시 열린다", async () => {
  const shell = renderWithShell("good");
  // 창 모드 큐브 A를 AI로 바꾼다
  fireEvent.click(await cubeButton("A"));
  fireEvent.click(within(dialog()).getByRole("radio", { name: /^AI/ }));
  await waitFor(() => expect(shell.openAiWindow).toHaveBeenCalledWith(0));
  // 이미 AI 모드인 큐브 B의 AI 줄을 다시 누른다(창을 X로 닫아 둔 경우)
  fireEvent.click(await cubeButton("B"));
  fireEvent.click(within(dialog()).getByRole("radio", { name: /^AI/ }));
  await waitFor(() => expect(shell.openAiWindow).toHaveBeenCalledWith(1));
});

it("정보 창에서 창 줄을 고르면 AI 창을 열지 않는다", async () => {
  const shell = renderWithShell("good");
  fireEvent.click(await cubeButton("B"));
  fireEvent.click(within(dialog()).getByRole("radio", { name: /^창/ }));
  await waitFor(() =>
    expect(within(dialog()).getByRole("radio", { name: /^창/ }).getAttribute("aria-checked")).toBe("true"),
  );
  expect(shell.openAiWindow).not.toHaveBeenCalled();
});

it("장치 추가는 따로 창을 띄우지 않고 단추 하나로 등록을 켜고 끄며, 안내는 미등록 큐브 아래에 보인다", async () => {
  const fake = createFakeApi(FIXTURES.pair!);
  const stop = vi.spyOn(fake.api, "stopPairing");
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <App api={fake.api} />
      <Where />
    </MemoryRouter>,
  );
  const devices = await screen.findByRole("group", { name: "장치" });
  const unreg = () => within(devices).getAllByRole("group", { name: /미등록$/ });
  expect(unreg()).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "장치 추가" }));
  expect(screen.getByLabelText("경로").textContent).toBe("/home");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("region", { name: "장치 추가" })).toBeNull();
  expect(await within(unreg()[0]!).findByText("패드 가운데에 올려 주세요")).toBeTruthy();
  expect(screen.getByText("등록 중 1/2")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "등록 끝내기" }));
  expect(stop).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole("button", { name: "장치 추가" })).toBeTruthy();
  expect(within(unreg()[0]!).getByText("미등록")).toBeTruthy();
});

it("자리가 다 찼으면 장치 추가는 등록을 시작하지 않고 알리기만 한다", async () => {
  const fake = createFakeApi(FIXTURES.good!);
  const start = vi.spyOn(fake.api, "startPairing");
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "장치 추가" }));
  expect(start).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toBe(
    "큐브 자리 여섯이 모두 차 있어요. 하나를 등록 해제하면 더할 수 있어요",
  );
});

it("미등록 큐브는 등록된 큐브와 합쳐 여섯 자리까지만 보인다", async () => {
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <App api={createFakeApi(FIXTURES.pair!).api} />
    </MemoryRouter>,
  );
  const devices = await screen.findByRole("group", { name: "장치" });
  expect(within(devices).getAllByRole("group", { name: /미등록$/ })).toHaveLength(2);
  cleanup();

  render(
    <MemoryRouter initialEntries={["/home"]}>
      <App api={createFakeApi({ ...FIXTURES.good!, discovered: ["7C:1E"] }).api} />
    </MemoryRouter>,
  );
  const full = await screen.findByRole("group", { name: "장치" });
  expect(within(full).queryAllByRole("group", { name: /미등록$/ })).toHaveLength(0);
});
