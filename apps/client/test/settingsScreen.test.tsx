import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});

function renderSettings(scn: string | Snapshot, path = "/settings") {
  const fake = createFakeApi(typeof scn === "string" ? FIXTURES[scn]! : scn);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  const now = () => fake.api.getSnapshot();
  return {
    ...fake,
    rules: async () => (await now()).settings.rules,
    prefs: async () => (await now()).settings.prefs,
    now,
  };
}
// 줄 하나: 제목(b)이 같은 줄의 값 칩이나 조작
const row = async (title: string) =>
  (await screen.findByText(title, { selector: ".row b" })).closest(".row")! as HTMLElement;
const rowValue = async (title: string) => (await row(title)).querySelector(".val")!.textContent;
const group = (name: string) =>
  fireEvent.click(within(screen.getByRole("navigation", { name: "설정 묶음" })).getByRole("button", { name }));

it("묶음이 여섯이고 처음에는 큐브 동작이 열려 있다", async () => {
  renderSettings("good");
  const nav = await screen.findByRole("navigation", { name: "설정 묶음" });
  expect(
    within(nav)
      .getAllByRole("button")
      .map((b) => b.textContent),
  ).toEqual(["큐브 동작", "장치", "AI", "앱", "게임", "테스트"]);
  expect(within(nav).getByRole("button", { name: "큐브 동작" }).getAttribute("aria-current")).toBe("true");
  expect(screen.getByRole("heading", { level: 2, name: "큐브 동작" })).toBeTruthy();
  group("앱");
  expect(screen.getByRole("heading", { level: 2, name: "앱" })).toBeTruthy();
  expect(screen.queryByText("넘기는 간격")).toBeNull();
});

it("?group=로 그 묶음이 열려 있다", async () => {
  renderSettings("good", "/settings?group=device");
  expect(await screen.findByRole("heading", { level: 3, name: "등록한 큐브" })).toBeTruthy();
  expect(screen.queryByText("넘기는 간격")).toBeNull();
});

it("동작하는 줄은 setRules를 부른다", async () => {
  const t = renderSettings("good");
  fireEvent.click(await screen.findByRole("switch", { name: "항상 위 창은 건너뛰기" }));
  expect((await t.rules()).topSkip).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect((await t.rules()).lift).toBe("close");
  fireEvent.click(screen.getByRole("button", { name: "반반" }));
  expect((await t.rules()).split2).toBe("half");
  fireEvent.click(screen.getByRole("button", { name: "세로 세 칸" }));
  fireEvent.click(screen.getByRole("button", { name: "세로 네 칸" }));
  expect(await t.rules()).toMatchObject({ split3: "col", split4: "col" });
  expect(screen.getByRole("button", { name: "반반" }).getAttribute("aria-pressed")).toBe("true");
});

it("값만 저장하는 줄은 setPrefs를 부른다", async () => {
  const t = renderSettings("good");
  fireEvent.click(await screen.findByRole("switch", { name: "놓아서 묶기" }));
  expect((await t.prefs()).dropBind).toBe(false);
  group("장치");
  fireEvent.change(screen.getByRole("slider", { name: "패드 LED 밝기" }), { target: { value: "40" } });
  // 큐브 윗면은 실제로 달라지는 8단계 눈금에만 선다. 저장은 %(단계 3 = 38%)
  const cube = screen.getByRole("slider", { name: "큐브 윗면 밝기" });
  expect([cube.getAttribute("min"), cube.getAttribute("max"), cube.getAttribute("step")]).toEqual(["1", "8", "1"]);
  fireEvent.change(cube, { target: { value: "3" } });
  expect(await t.prefs()).toMatchObject({ padLed: 40, cubeLed: 38 });
  expect(screen.getByText("3 / 8")).toBeTruthy();
  group("AI");
  fireEvent.click(screen.getByRole("switch", { name: "스킬을 깔기 전에 묻기" }));
  fireEvent.click(screen.getByRole("switch", { name: "웹에 나가는 도구 쓰기" }));
  group("앱");
  fireEvent.click(screen.getByRole("switch", { name: "PC를 켤 때 함께 시작" }));
  fireEvent.click(screen.getByRole("switch", { name: "창을 닫아도 위젯으로 남기" }));
  fireEvent.click(screen.getByRole("switch", { name: "사용 기록 모으기" }));
  expect(await t.prefs()).toMatchObject({
    dropBind: false,
    askInstall: false,
    webTools: true,
    autoStart: false,
    tray: false,
    usageLog: true,
  });
});

it("끌고 있는 막대와 방금 누른 스위치는 늦게 온 옛 상태로 되돌아가지 않는다", async () => {
  const t = renderSettings("good");
  const stale = structuredClone(FIXTURES.good!);
  fireEvent.click(await screen.findByRole("switch", { name: "놓아서 묶기" }));
  act(() => t.push(stale)); // 옛 값(켬)을 담은 스냅샷이 뒤늦게 온다
  expect(screen.getByRole("switch", { name: "놓아서 묶기" }).getAttribute("aria-checked")).toBe("false");
  group("장치");
  const pad = screen.getByRole("slider", { name: "패드 LED 밝기" }) as HTMLInputElement;
  fireEvent.change(pad, { target: { value: "45" } });
  const mid = structuredClone(FIXTURES.good!);
  mid.settings.prefs.padLed = 40; // 끄는 도중의 중간 값
  act(() => t.push(mid));
  expect(pad.value).toBe("45");
});

it("값만 보이는 줄은 값을 적는다", async () => {
  renderSettings("good");
  expect(await rowValue("넘기는 간격")).toBe("1초 · 0.5초 · 1초");
  expect((await row("넘기는 간격")).textContent).toContain("조금 돌리면 · 많이 돌리면 · 세운 뒤 확정");
  expect(await rowValue("살짝 떴을 때 기다리기")).toBe("3초");
  expect(await rowValue("묶지 않을 앱")).toBe("0개");
  group("장치");
  expect(await rowValue("배터리 경고 기준")).toBe("30%");
});

it("장치에서 연결된 큐브 수를 표시하고 패드 연결이 끊기면 상태를 바꾼다", async () => {
  const t = renderSettings("three", "/settings?group=device");
  expect(await rowValue("연결된 큐브")).toBe("6 / 6개");
  const next = structuredClone(FIXTURES.three!);
  next.cubes[0]!.link = "down";
  next.cubes[0]!.downReason = "dock";
  act(() => t.push(next));
  expect(await rowValue("연결된 큐브")).toBe("5 / 6개");
  act(() => t.push(FIXTURES.usb!));
  expect(await rowValue("연결된 큐브")).toBe("패드 연결 끊김");
});

it("장치에서 연결된 큐브 수를 표시하고 패드 연결이 끊기면 상태를 바꾼다", async () => {
  const t = renderSettings("three", "/settings?group=device");
  expect(await rowValue("연결된 큐브")).toBe("6 / 6개");
  const next = structuredClone(FIXTURES.three!);
  next.cubes[0]!.link = "down";
  next.cubes[0]!.downReason = "dock";
  act(() => t.push(next));
  expect(await rowValue("연결된 큐브")).toBe("5 / 6개");
  act(() => t.push(FIXTURES.usb!));
  expect(await rowValue("연결된 큐브")).toBe("패드 연결 끊김");
});

it("스냅샷의 묶지 않을 앱 수를 적는다", async () => {
  const s = structuredClone(FIXTURES.good!);
  s.settings.rules.skipApps = ["a.exe", "b.exe"];
  renderSettings(s);
  expect(await rowValue("묶지 않을 앱")).toBe("2개");
});

it("모니터가 둘 이상일 때만 모니터 줄이 있고 setMonitor를 부른다", async () => {
  const t = renderSettings("good"); // 모니터 둘
  const r = await row("창을 놓을 모니터");
  fireEvent.click(within(r).getByRole("button", { name: "2번" }));
  expect((await t.now()).monitor.no).toBe(2);
  cleanup();
  const one = structuredClone(FIXTURES.good!);
  one.monitor.count = 1;
  renderSettings(one);
  await screen.findByText("넘기는 간격");
  expect(screen.queryByText("창을 놓을 모니터")).toBeNull();
});

it("AI 묶음은 과정을 맡는 AI 한 줄만 보인다", async () => {
  renderSettings("good", "/settings?group=ai");
  expect(await rowValue("과정을 맡는 AI")).toBe("GPT");
  expect((await row("과정을 맡는 AI")).textContent).toContain("모든 과정");
  expect(screen.queryByText("읽기 과정을 맡는 AI")).toBeNull();
  expect(screen.queryByText("쓰기 과정을 맡는 AI")).toBeNull();
});

it("등록 해제는 두 번 눌러야 한다", async () => {
  const t = renderSettings("good", "/settings?group=device");
  const f = await row("큐브 F");
  expect(f.textContent).toContain("등록 번호 5, 책상 위");
  fireEvent.click(within(f).getByRole("button", { name: "등록 해제" }));
  expect((await t.now()).cubes).toHaveLength(6); // 한 번으로는 그대로다
  fireEvent.click(within(f).getByRole("button", { name: "해제 확인" }));
  await waitFor(async () => expect((await t.now()).cubes.map((c) => c.name)).toEqual(["A", "B", "C", "D", "E"]));
  expect(screen.queryByText("큐브 F")).toBeNull();
});

it("등록 해제를 한 번 누른 뒤 그 자리에 다른 큐브가 오면 그 큐브는 준비되지 않은 채다", async () => {
  const t = renderSettings("good", "/settings?group=device");
  fireEvent.click(within(await row("큐브 A")).getByRole("button", { name: "등록 해제" }));
  const next = structuredClone(await t.now());
  next.cubes[0]!.mac4 = "ZZ:99"; // 슬롯 0에 다른 큐브가 등록됐다
  act(() => t.push(next));
  const spy = vi.spyOn(t.api, "unregisterCube");
  const button = within(await row("큐브 A")).getByRole("button", { name: /해제/ });
  const label = button.textContent;
  fireEvent.click(button);
  expect(spy).not.toHaveBeenCalled();
  expect((await t.now()).cubes).toHaveLength(6);
  expect(label).toBe("등록 해제");
});

it("자리가 다 찼으면 안내만, 비었으면 등록 시작 단추가 있다", async () => {
  renderSettings("good", "/settings?group=device");
  expect(
    await screen.findByText("큐브 자리 여섯이 모두 차 있어요. 하나를 등록 해제하면 새 큐브를 더할 수 있어요."),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "큐브 등록 시작" })).toBeNull();
  expect(screen.getAllByRole("listitem").map((li) => li.querySelector("b")!.textContent)).toEqual([
    "패드 연결",
    "큐브 등록",
    "자리 확인",
  ]);
  cleanup();
  renderSettings("three", "/settings?group=device");
  expect(await screen.findByRole("button", { name: "큐브 등록 시작" })).toBeTruthy();
});

it("등록을 시작하면 안내가 따라가고 끝내기로 멈춘다", async () => {
  const t = renderSettings("three", "/settings?group=device");
  fireEvent.click(await screen.findByRole("button", { name: "큐브 등록 시작" }));
  expect(await screen.findByText("큐브 하나를 확인점에 올려 주세요 (1/3)")).toBeTruthy();
  const s = await t.now();
  act(() => t.push({ ...s, pairing: { total: 3, done: [3] } }));
  expect(await screen.findByText("D로 등록했어요 · 내리고 다음 큐브를 올려 주세요 (2/3)")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "등록 끝내기" }));
  await waitFor(async () => expect((await t.now()).pairing).toBeNull());
  expect(await screen.findByRole("button", { name: "큐브 등록 시작" })).toBeTruthy();
});

it("등록하는 중에 다른 화면으로 가면 등록을 끝낸다", async () => {
  const t = renderSettings("three", "/settings?group=device");
  const stop = vi.spyOn(t.api, "stopPairing");
  fireEvent.click(await screen.findByRole("button", { name: "큐브 등록 시작" }));
  expect(await screen.findByText("큐브 하나를 확인점에 올려 주세요 (1/3)")).toBeTruthy();
  expect(stop).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("navigation", { name: "화면" })).getByRole("button", { name: "홈" }));
  expect(stop).toHaveBeenCalledTimes(1);
  expect((await t.now()).pairing).toBeNull();
});

it("스킬 목록은 수를 적고 지금 받기는 알리기만 한다", async () => {
  renderSettings("good", "/settings?group=ai");
  expect((await row("스킬 목록")).textContent).toContain("앱에 든 목록 3개");
  fireEvent.click(screen.getByRole("button", { name: "지금 받기" }));
  expect(screen.getByRole("status").textContent).toBe("목록은 앱을 업데이트할 때 바뀌어요");
});

it("내 PC의 스킬을 불러오고 수를 알린다", async () => {
  renderSettings("good", "/settings?group=ai");
  fireEvent.click(await screen.findByRole("button", { name: "불러오기" }));
  expect(await screen.findByText("내 PC의 스킬 0개를 불러왔어요")).toBeTruthy();
});

it("테마는 시스템 · 밝게 · 어둡게다", async () => {
  renderSettings("good", "/settings?group=app");
  const theme = await screen.findByRole("group", { name: "화면 테마" });
  const root = document.documentElement;
  fireEvent.click(within(theme).getByRole("button", { name: "어둡게" }));
  expect(root.dataset.theme).toBe("dark");
  expect(localStorage.getItem("cs-theme")).toBe("dark");
  expect(screen.getByRole("button", { name: "밝게 보기" })).toBeTruthy(); // 탭 줄의 해 · 달 단추도 따라온다
  fireEvent.click(within(theme).getByRole("button", { name: "밝게" }));
  expect(root.dataset.theme).toBe("light");
  fireEvent.click(within(theme).getByRole("button", { name: "시스템" }));
  expect(root.dataset.theme).toBeUndefined();
  expect(localStorage.getItem("cs-theme")).toBeNull();
  expect(within(theme).getByRole("button", { name: "시스템" }).getAttribute("aria-pressed")).toBe("true");
});

const acct = (scn: string) => renderSettings(scn, "/settings?group=ai");

it("계정 off: 연결을 누르면 connectAccount를 한 번만 부르고 끝날 때까지 단추가 잠긴다", async () => {
  const t = acct("noAccount");
  const open = vi.spyOn(window, "open");
  let done!: () => void;
  const spy = vi.spyOn(t.api, "connectAccount").mockReturnValue(new Promise<string>((r) => (done = () => r(""))));
  const r = await row("ChatGPT 계정");
  expect(within(r).getByText(/연결하면 쓰고 있는 ChatGPT 요금제로 일해요/)).toBeTruthy();
  const btn = within(r).getByRole("button", { name: "연결" }) as HTMLButtonElement;
  fireEvent.click(btn);
  expect(btn.disabled).toBe(true);
  fireEvent.click(btn);
  expect(spy).toHaveBeenCalledTimes(1);
  await act(async () => done());
  await waitFor(() => expect(btn.disabled).toBe(false));
  expect(open).not.toHaveBeenCalled();
  open.mockRestore();
});

it("계정 off: 연결이 거절되면 알림에 까닭이 뜬다", async () => {
  const t = acct("noAccount");
  vi.spyOn(t.api, "connectAccount").mockRejectedValue(new Error("브라우저를 열지 못했어요"));
  fireEvent.click(within(await row("ChatGPT 계정")).getByRole("button", { name: "연결" }));
  expect(await screen.findByText("브라우저를 열지 못했어요")).toBeTruthy();
});

it("계정 wait: 기다리는 글과 취소, 누르면 disconnectAccount", async () => {
  const t = acct("waitAccount");
  const spy = vi.spyOn(t.api, "disconnectAccount");
  const r = await row("ChatGPT 계정");
  expect(within(r).getByText(/브라우저에서 로그인을 기다리고 있어요/)).toBeTruthy();
  expect(within(r).queryByRole("button", { name: "연결" })).toBeNull();
  fireEvent.click(within(r).getByRole("button", { name: "취소" }));
  expect(spy).toHaveBeenCalledTimes(1);
});

it("계정 on: 요금제 글과 연결 끊기", async () => {
  const t = acct("good");
  const spy = vi.spyOn(t.api, "disconnectAccount");
  const r = await row("ChatGPT 계정");
  expect(within(r).getByText("Plus 요금제로 연결됐어요")).toBeTruthy();
  fireEvent.click(within(r).getByRole("button", { name: "연결 끊기" }));
  expect(spy).toHaveBeenCalledTimes(1);
});

it("계정 none: Codex 없음 글만 있고 단추가 없다", async () => {
  acct("noCodex");
  const r = await row("ChatGPT 계정");
  expect(
    within(r).getByText("이 PC에 Codex가 없어서 연결할 수 없어요. Codex를 깐 뒤 앱을 다시 열어 주세요."),
  ).toBeTruthy();
  expect(within(r).queryByRole("button")).toBeNull();
});

const consentTitle = "초안 개선에 내 용도 글과 초안 보내기";
it("클라우드가 켜져 있을 때만 동의 줄과 고지 문구가 보인다", async () => {
  renderSettings("good", "/settings?group=app");
  expect(await row(consentTitle)).toBeTruthy();
  expect(screen.getByText(/초안을 만들고 고칠 때 용도 글과 초안은 AI 회사\(Anthropic\)로 보내져요/)).toBeTruthy();
  cleanup();
  const off = structuredClone(FIXTURES.good!);
  off.cloud.on = false;
  renderSettings(off, "/settings?group=app");
  await screen.findByText("사용 기록 모으기", { selector: ".row b" });
  expect(screen.queryByText(consentTitle)).toBeNull();
  expect(screen.queryByText(/초안을 만들고 고칠 때 용도 글과 초안은 AI 회사/)).toBeNull();
});

it("사용 기록 모으기가 꺼져 있으면 동의 스위치가 꺼져 있고 누를 수 없다", async () => {
  const t = renderSettings("good", "/settings?group=app");
  const sw = (await screen.findByRole("switch", { name: consentTitle })) as HTMLButtonElement;
  expect(sw.getAttribute("aria-checked")).toBe("false");
  expect(sw.disabled).toBe(true);
  expect((await row(consentTitle)).textContent).toContain("사용 기록 모으기를 켜야 고를 수 있어요");
  fireEvent.click(sw);
  expect((await t.now()).cloud.share).toBe(false);
});

it("사용 기록 모으기를 켠 뒤 동의 스위치를 켜면 setShare(true)를 부른다", async () => {
  const t = renderSettings("good", "/settings?group=app");
  const spy = vi.spyOn(t.api, "setShare");
  fireEvent.click(await screen.findByRole("switch", { name: "사용 기록 모으기" }));
  const sw = screen.getByRole("switch", { name: consentTitle }) as HTMLButtonElement;
  await waitFor(() => expect(sw.disabled).toBe(false));
  fireEvent.click(sw);
  expect(spy).toHaveBeenCalledWith(true);
  expect((await t.now()).cloud.share).toBe(true);
  expect(sw.getAttribute("aria-checked")).toBe("true");
});

it("사용 기록 모으기를 껐다 다시 켜도 동의 스위치는 꺼진 채다", async () => {
  const on = structuredClone(FIXTURES.good!);
  on.settings.prefs.usageLog = true;
  on.cloud.share = true;
  renderSettings(on, "/settings?group=app");
  const log = await screen.findByRole("switch", { name: "사용 기록 모으기" });
  const sw = screen.getByRole("switch", { name: consentTitle }) as HTMLButtonElement;
  expect(sw.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(log);
  await waitFor(() => expect(sw.disabled).toBe(true));
  fireEvent.click(log);
  await waitFor(() => expect(sw.disabled).toBe(false));
  expect(sw.getAttribute("aria-checked")).toBe("false");
});

it("전체 다시 찾기는 한 번만 요청하고 실패 뒤 다시 누를 수 있다", async () => {
  const t = renderSettings("three", "/settings?group=device");
  const button = (await screen.findByRole("button", { name: "전체 다시 찾기" })) as HTMLButtonElement;
  let reject!: (reason: Error) => void;
  const scan = vi.spyOn(t.api, "rescanDevices").mockImplementationOnce(
    () =>
      new Promise<void>((_, no) => {
        reject = no;
      }),
  );
  const before = await t.now();
  fireEvent.click(button);
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(scan).toHaveBeenCalledTimes(1);
  await act(async () => reject(new Error("패드가 응답하지 않아요")));
  expect(await screen.findByText("패드가 응답하지 않아요")).toBeTruthy();
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  await screen.findByText("큐브 검색을 요청했어요");
  expect(scan).toHaveBeenCalledTimes(2);
  expect(await t.now()).toEqual(before);
});

it("목록은 등록 여부 · 연결 상태를 보여 주고 누른 큐브 ID만 깜빡인다", async () => {
  const s = structuredClone(FIXTURES.lost!);
  const t = renderSettings(s, "/settings?group=device");
  const connected = await row("큐브 A");
  const disconnected = await row("큐브 F");
  expect(connected.textContent).toContain("연결됨");
  expect(connected.textContent).toContain("3F:A1");
  expect(disconnected.textContent).toContain("연결 끊김");
  expect((within(disconnected).getByRole("button", { name: /깜빡이기/ }) as HTMLButtonElement).disabled).toBe(true);
  const next = { ...s, discovered: ["AA:11", "BB:22"] };
  act(() => t.push(next));
  const find = vi.spyOn(t.api, "findDevice");
  const fresh = await row("큐브 BB:22");
  expect(fresh.textContent).toContain("미등록");
  expect(fresh.textContent).toContain("연결됨");
  fireEvent.click(within(fresh).getByRole("button", { name: /깜빡이기/ }));
  await screen.findByText("큐브 BB:22에 깜빡임을 요청했어요");
  fireEvent.click(within(connected).getByRole("button", { name: /깜빡이기/ }));
  await screen.findByText("큐브 A에 깜빡임을 요청했어요");
  expect(find.mock.calls).toEqual([["BB:22"], ["3F:A1"]]);
  expect(await t.now()).toEqual(next);
  act(() => t.push(s));
  expect(screen.queryByText("큐브 BB:22")).toBeNull();
});

it("패드 연결이 끊기면 목록에서 미등록 큐브를 빼고 요청을 막는다", async () => {
  const online = { ...structuredClone(FIXTURES.three!), discovered: ["AA:11"] };
  const t = renderSettings(online, "/settings?group=device");
  const signal = within(await row("큐브 AA:11")).getByRole("button", { name: /깜빡이기/ });
  let sent!: () => void;
  vi.spyOn(t.api, "findDevice").mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        sent = resolve;
      }),
  );
  fireEvent.click(signal);
  const lost = structuredClone(online);
  lost.pad.session = "lost";
  act(() => t.push(lost));
  expect(screen.queryByText("큐브 AA:11")).toBeNull();
  expect((await row("큐브 A")).textContent).toContain("알 수 없음");
  for (const b of screen.getAllByRole("button", { name: /전체 다시 찾기|깜빡이기/ }))
    expect((b as HTMLButtonElement).disabled).toBe(true);
  await act(async () => sent());
  expect(screen.queryByText("큐브 AA:11에 깜빡임을 요청했어요")).toBeNull();
  act(() => t.push(online));
  expect(
    (within(await row("큐브 AA:11")).getByRole("button", { name: /깜빡이기/ }) as HTMLButtonElement).disabled,
  ).toBe(false);
});

it("테스트 묶음은 지연 시간을 보이고, LED · 센서 테스트를 켜고, 떠나면 끈다", async () => {
  const t = renderSettings("good", "/settings?group=test");
  const setTest = vi.spyOn(t.api, "setTest");
  await waitFor(async () => expect(await rowValue("패드 USB 왕복")).toBe("28 ms · 평균 28 · 최대 56"));
  fireEvent.click(within(await row("패드 · 큐브 LED")).getByRole("button", { name: "색 순환" }));
  expect(setTest).toHaveBeenLastCalledWith({ led: "cycle", sensors: false });
  fireEvent.click(await screen.findByRole("switch", { name: "패드 센서 보기" }));
  expect(setTest).toHaveBeenLastCalledWith({ led: "cycle", sensors: true });
  const grid = await screen.findByRole("img", { name: "패드 적외선 센서 값" });
  await waitFor(() => expect(grid.querySelectorAll("span")).toHaveLength(77));
  group("앱");
  expect(setTest).toHaveBeenLastCalledWith({ led: "off", sensors: false });
});

it("테스트 묶음의 알림 보내기는 허용돼 있으면 창 알림을 한 번 띄운다", async () => {
  const shown: unknown[][] = [];
  class Fake {
    static permission = "granted";
    constructor(...a: unknown[]) {
      shown.push(a);
    }
  }
  vi.stubGlobal("Notification", Fake);
  try {
    renderSettings("good", "/settings?group=test");
    fireEvent.click(await screen.findByRole("button", { name: "알림 보내기" }));
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0]?.[0]).toBe("CubeSpace");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("테스트 묶음의 알림 보내기는 막혀 있으면 알림 글로 알리고 띄우지 않는다", async () => {
  const shown: unknown[][] = [];
  class Fake {
    static permission = "denied";
    constructor(...a: unknown[]) {
      shown.push(a);
    }
  }
  vi.stubGlobal("Notification", Fake);
  try {
    renderSettings("good", "/settings?group=test");
    fireEvent.click(await screen.findByRole("button", { name: "알림 보내기" }));
    expect(await screen.findByText(/창 알림이 막혀 있어요/)).toBeTruthy();
    expect(shown).toHaveLength(0);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("센서 보기는 실시간 값과 누적 최댓값을 나란히 보이고, 보는 동안은 50 ms마다 읽는다", async () => {
  const t = renderSettings("good", "/settings?group=test");
  const diag = await t.api.getDiag();
  const cells = (first: number) => Array.from({ length: 77 }, (_, i) => (i === 0 ? first : 5));
  const read = vi
    .spyOn(t.api, "getDiag")
    .mockImplementation(async () => ({ ...diag, sensors: cells(30), sensorPeak: cells(100) }));
  fireEvent.click(await screen.findByRole("switch", { name: "패드 센서 보기" }));
  // 실시간과 누적은 따로 제목을 단 두 칸으로 나뉜다
  expect(screen.getByRole("heading", { level: 3, name: "실시간" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 3, name: "누적 최댓값" })).toBeTruthy();
  const first = async (name: string) => (await screen.findByRole("img", { name })).querySelector("span")?.textContent;
  await waitFor(async () => expect(await first("패드 적외선 센서 값")).toBe("30"));
  expect(await first("패드 적외선 센서 최댓값")).toBe("100");
  const n = read.mock.calls.length;
  await new Promise((r) => setTimeout(r, 300));
  expect(read.mock.calls.length - n).toBeGreaterThanOrEqual(3); // 0.5초 주기라면 0 ~ 1번
});

it("게임 묶음: 난이도를 고르면 setPrefs로 저장되고, 최고 기록을 난이도별로 보이며, 기록 지우기는 한 번 더 눌러야 한다", async () => {
  const t = renderSettings("good", "/settings?group=game");
  expect(await screen.findByRole("heading", { level: 2, name: "게임" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "보통" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "어려움" }));
  await waitFor(async () => expect((await t.prefs()).gameLevel).toBe(2));
  expect(screen.getByRole("button", { name: "어려움" }).getAttribute("aria-pressed")).toBe("true");
  // 기록이 없으면 안내만, 지우기는 막혀 있다
  expect(within(screen.getByRole("region", { name: "벽돌깨기 최고 기록" })).getAllByText("기록 없음")).toHaveLength(3);
  expect((screen.getByRole("button", { name: "기록 지우기" }) as HTMLButtonElement).disabled).toBe(true);
  await t.api.setPrefs({ gameBest: { breakout: [3, 12, 0], dodge: [0, 0, 41] } });
  expect(await screen.findByText("12점")).toBeTruthy();
  expect(screen.getByText("3점")).toBeTruthy();
  expect(screen.getByText("41초")).toBeTruthy(); // 피하기는 초 단위
  fireEvent.click(screen.getByRole("button", { name: "기록 지우기" }));
  expect((await t.prefs()).gameBest).toEqual({ breakout: [3, 12, 0], dodge: [0, 0, 41] }); // 첫 번째 누름은 준비만
  fireEvent.click(screen.getByRole("button", { name: "지우기 확인" }));
  await waitFor(async () => expect((await t.prefs()).gameBest).toEqual({}));
  expect(within(screen.getByRole("region", { name: "벽돌깨기 최고 기록" })).getAllByText("기록 없음")).toHaveLength(3);
  expect(within(screen.getByRole("region", { name: "피하기 최고 기록" })).getAllByText("기록 없음")).toHaveLength(3);
});
