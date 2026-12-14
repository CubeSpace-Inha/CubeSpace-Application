import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import type { ShellApi } from "../src/shell";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { CubeTile } from "../src/renderer/parts/CubeTile";
import { Face } from "../src/renderer/parts/Face";

afterEach(cleanup);

function Where() {
  const l = useLocation();
  return <output aria-label="경로">{l.pathname + l.search}</output>;
}

function renderSnapshot(s: Snapshot, path = "/home?view=desk") {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={createFakeApi(s).api} />
      <Where />
    </MemoryRouter>,
  );
}
const renderNow = (scn: string) => renderSnapshot(FIXTURES[scn]!);

it("판정 문장과 연결 줄, 책상 판을 그린다", async () => {
  renderNow("good");
  expect(await screen.findByRole("heading", { level: 2, name: "패드와 큐브 6개 모두 연결됐어요" })).toBeTruthy();
  const rail = screen.getByRole("group", { name: "연결" });
  expect(within(rail).getAllByRole("button")).toHaveLength(8); // PC, 패드, 큐브 여섯
  expect(within(rail).getByRole("button", { name: /^큐브 F, 책상 위, 배터리 12%/ })).toBeTruthy();
  const desk = screen.getByRole("region", { name: "책상" });
  expect(within(desk).getByRole("button", { name: /^큐브 A, 패드 위/ })).toBeTruthy();
  // 맡은 것이 있으면 이름표에 붙는다: 창 모드는 창 이름, AI 모드는 지금 프리셋 이름
  expect(within(desk).getByRole("button", { name: "큐브 A, 패드 위, 배터리 78%, cube-space 맡음" })).toBeTruthy();
  expect(within(desk).getByRole("button", { name: /^큐브 B, 패드 위, 배터리 64%, 웹 앱 개발 맡음/ })).toBeTruthy();
  // 패드 위 셋, 도크 둘, 책상 위 하나가 각자 자리에 있다
  expect(desk.querySelectorAll(".pad [data-cube]")).toHaveLength(3);
  expect(desk.querySelectorAll(".dock [data-cube]")).toHaveLength(2);
  expect(desk.querySelectorAll(".free [data-cube]")).toHaveLength(1);
});

it("큐브 카드 아래에 모드와 상관없이 창 줄과 AI 줄이 항상 보인다", async () => {
  renderSnapshot(FIXTURES.good!, "/home");
  await screen.findByRole("button", { name: /^큐브 A, 패드 위/ });
  const tasks = (cube: string) =>
    [...document.querySelectorAll(`.gallery-device [data-dev="${cube}"] .device-task`)].map((el) => el.textContent);
  const a = tasks("A"); // 창 모드
  const b = tasks("B"); // AI 모드
  expect(a).toHaveLength(2);
  expect(b).toHaveLength(2);
  expect(a[0]).toBe("창cube-space");
  expect(a[1]!.startsWith("AI")).toBe(true);
  expect(b[0]!.startsWith("창")).toBe(true);
  expect(b[1]).toBe("AI웹 앱 개발");
});

it("패드 위 큐브의 칸을 그리고 AI 모드 큐브의 칸도 그린다", async () => {
  renderNow("good");
  await screen.findByRole("region", { name: "책상" });
  // A, B(AI), C의 칸. 한 겹은 번짐용으로 한 번 더 깔린다
  expect(document.querySelectorAll(".pad .zones > .zb")).toHaveLength(3);
  expect(document.querySelectorAll(".pad .zones .ring")).toHaveLength(0);
});

it("큐브가 셋이면 연결 줄이 다섯 칸이다", async () => {
  renderNow("three");
  const rail = await screen.findByRole("group", { name: "연결" });
  expect(within(rail).getAllByRole("button")).toHaveLength(5);
  expect(rail.style.getPropertyValue("--n")).toBe("5");
  expect(screen.getByRole("heading", { level: 2, name: "패드와 큐브 3개 모두 연결됐어요" })).toBeTruthy();
});

it("등록한 큐브가 없어도 연결 줄(PC · 패드)과 책상 판이 그려진다", async () => {
  renderNow("empty");
  const rail = await screen.findByRole("group", { name: "연결" });
  expect(within(rail).getAllByRole("button")).toHaveLength(2);
  expect(rail.style.getPropertyValue("--n")).toBe("2");
  const desk = screen.getByRole("region", { name: "책상" });
  expect(desk.querySelectorAll("[data-cube]")).toHaveLength(0);
  expect(within(desk).getByText("패드")).toBeTruthy();
  expect(within(desk).getByText("도크")).toBeTruthy();
});

it("등록한 큐브가 없으면 등록 안내만 나오고 큐브 등록하기 단추는 없다(#46)", async () => {
  renderNow("empty");
  expect(await screen.findByRole("heading", { level: 2, name: "등록한 큐브가 없어요" })).toBeTruthy();
  expect(screen.getByText("설정에서 큐브를 등록해 주세요.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "큐브 등록하기" })).toBeNull();
});

it.each([
  ["usb", "패드가 PC와 연결돼 있지 않아요"],
  ["lost", "큐브 F와 연결이 끊겼어요"],
  ["pwr", "도크가 충전을 멈췄어요"],
  ["lift", "큐브 C가 살짝 떴어요"],
])("%s 상황의 제목", async (scn, title) => {
  renderNow(scn);
  expect(await screen.findByRole("heading", { level: 2, name: title })).toBeTruthy();
});

it("충전이 멈추면 도크 옆에 전원 확인을 적는다", async () => {
  renderNow("pwr");
  expect(await screen.findByText("전원 확인")).toBeTruthy();
});

it("충전이 정상이면 전원 확인이 없다", async () => {
  renderNow("good");
  await screen.findByRole("region", { name: "책상" });
  expect(screen.queryByText("전원 확인")).toBeNull();
});

it("패드가 빠지면 패드 옆에 USB 빠짐을 적고 창 자리를 지운다", async () => {
  renderNow("usb");
  const desk = await screen.findByRole("region", { name: "책상" });
  expect(within(desk).getByText("USB 빠짐")).toBeTruthy();
  expect(within(desk).getByRole("button", { name: /^큐브 A, 알 수 없음/ })).toBeTruthy();
  expect(desk.querySelectorAll(".zb")).toHaveLength(0);
});

it("끊긴 큐브는 책상 위에 끊김 글자와 함께 놓인다", async () => {
  renderNow("lost");
  const desk = await screen.findByRole("region", { name: "책상" });
  const f = within(desk).getByRole("button", { name: /^큐브 F, 연결 끊김/ });
  expect(f.classList.contains("lost")).toBe(true);
  expect(within(f).getByText("끊김")).toBeTruthy();
});

it("살짝 뜬 큐브는 패드 위에서 살짝 뜸 글자가 붙고 창 자리 테두리가 깜박인다", async () => {
  renderNow("lift");
  const desk = await screen.findByRole("region", { name: "책상" });
  const c = within(desk).getByRole("button", { name: /^큐브 C, 살짝 뜸/ });
  expect(within(c).getByText("살짝 뜸")).toBeTruthy();
  expect(desk.querySelectorAll(".pad .zones > .zb.lift")).toHaveLength(1);
});

it("배터리를 모르는 큐브에는 배터리 글자가 없다", async () => {
  const s = structuredClone(FIXTURES.good!);
  s.cubes[0]!.battPct = null;
  renderSnapshot(s);
  const desk = await screen.findByRole("region", { name: "책상" });
  const a = within(desk).getByRole("button", { name: /^큐브 A/ });
  expect(a.getAttribute("aria-label")).toBe("큐브 A, 패드 위, cube-space 맡음");
  expect(a.querySelector(".bat")).toBeNull();
});

it("사각형이 아주 얇아 칸 범위가 거꾸로 된 창 자리는 그리지 않는다", async () => {
  const s = structuredClone(FIXTURES.good!);
  s.layout = [{ window: "w1", rect: [0.5, 0, 0.5, 1] }]; // 너비 0: c1 = c0 - 1
  renderSnapshot(s);
  await screen.findByRole("region", { name: "책상" });
  expect(document.querySelectorAll(".pad .zb")).toHaveLength(0);
});

it("Face는 앱 이름과 LED 도안 이름을 모두 그리고 모르는 것은 빈 틀로 그린다", () => {
  const lit = (icon: string) => {
    const { container } = render(<Face icon={icon} />);
    return container.querySelectorAll("g.lit rect").length;
  };
  expect(lit("Chrome")).toBeGreaterThan(0); // 앱 이름(APP_ICONS)
  expect(lit("q")).toBe(18); // LED 도안 이름(ICON_ROWS)
  expect(lit("없는 앱 이름")).toBe(28); // 빈 틀(frame): 둘레 28칸
});

it("Face의 어둡게와 작게", () => {
  const { container } = render(
    <>
      <Face icon="q" dim />
      <Face icon="q" tiny />
    </>,
  );
  const [dim, tiny] = [...container.querySelectorAll("svg.face")];
  expect(dim!.querySelector("g[opacity='0.52']")).toBeTruthy();
  expect(dim!.querySelector("g[filter]")).toBeNull();
  expect(tiny!.querySelector("g.off")).toBeNull();
  expect(tiny!.querySelector("g[filter]")).toBeNull();
});

it("CubeTile은 색을 주면 밑줄 색 변수를 단다", () => {
  const { container } = render(
    <>
      <CubeTile name="A" />
      <CubeTile name="B" color="var(--z2)" />
    </>,
  );
  const [a, b] = [...container.querySelectorAll("i.ct")];
  expect(a!.hasAttribute("style")).toBe(false);
  expect((b as HTMLElement).style.getPropertyValue("--z")).toBe("var(--z2)");
});

it("갤러리에서 큐브 정보를 열고 프리셋 목록을 접었다 펼친다", async () => {
  renderSnapshot(FIXTURES.good!, "/home");
  const devices = await screen.findByRole("group", { name: "장치" });
  expect(within(devices).getAllByRole("button")).toHaveLength(7);
  const cube = within(devices).getByRole("button", { name: /^큐브 A,/ });
  const preset = screen.getByRole("button", { name: /^버그 고치기 프리셋/ });
  fireEvent.mouseOver(cube);
  expect(preset.classList.contains("hot")).toBe(true);
  fireEvent.click(cube);
  fireEvent.mouseOut(cube);
  expect(preset.classList.contains("hot")).toBe(true);
  fireEvent.click(within(screen.getByRole("dialog", { name: "장치 정보" })).getByRole("button", { name: "닫기" }));
  expect(preset.classList.contains("hot")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "프리셋 접기" }));
  expect(screen.queryByRole("complementary", { name: "프리셋" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "프리셋 펼치기" }));
  expect(screen.getByRole("complementary", { name: "프리셋" })).toBeTruthy();
});

const withShell = (s: Snapshot) => {
  const shell: ShellApi = {
    pickFolder: () => Promise.resolve(null),
    closeAiWindow: () => {},
    openAiWindow: () => Promise.resolve(),
    openMain: () => Promise.resolve(),
    onGo: () => () => {},
    openAccess: vi.fn(() => Promise.resolve()),
    openLink: () => Promise.resolve(false),
    openAiFile: () => Promise.resolve(),
  };
  render(
    <MemoryRouter initialEntries={["/home?view=desk"]}>
      <App api={createFakeApi(s).api} shell={shell} />
    </MemoryRouter>,
  );
  return shell;
};

it("창 권한이 없으면 설정 열기 단추가 있고 누르면 시스템 설정을 연다", async () => {
  const shell = withShell(FIXTURES.perm!);
  expect(
    await screen.findByRole("heading", { level: 2, name: "창을 옮기려면 손쉬운 사용 권한이 필요해요" }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "설정 열기" }));
  expect(shell.openAccess).toHaveBeenCalledTimes(1);
});

it("창 번호를 얻지 못하는 macOS에는 단추가 없다", async () => {
  withShell({ ...FIXTURES.good!, winIssue: "unsupported" });
  expect(await screen.findByRole("heading", { level: 2, name: "이 macOS에서는 창을 옮길 수 없어요" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "설정 열기" })).toBeNull();
});
