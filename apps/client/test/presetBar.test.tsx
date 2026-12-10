import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

afterEach(cleanup);

function Where() {
  const l = useLocation();
  return <output aria-label="경로">{l.pathname + l.search}</output>;
}

function renderNow(s: Snapshot) {
  render(
    <MemoryRouter initialEntries={["/home?view=desk"]}>
      <App api={createFakeApi(s).api} />
      <Where />
    </MemoryRouter>,
  );
}
const good = () => structuredClone(FIXTURES.good!);
const bar = () => screen.findByRole("complementary", { name: "프리셋" });

it("큐브 전환 목록과 보관함이 따로 묶인다", async () => {
  renderNow(good());
  const b = await bar();
  expect(within(b).getByText("큐브 전환 목록").closest(".psh")!.textContent).toBe("큐브 전환 목록4");
  expect(within(b).getByText("보관함").closest(".psh")!.textContent).toBe("보관함1");
  const web = within(b).getByRole("button", {
    name: "웹 앱 개발 프리셋, 큐브 B에 기획만, 지금, 큐브 F에 전체 과정, 지금",
  });
  expect(within(b).getByRole("button", { name: "발표 자료 프리셋, 쓰지 않음" })).toBeTruthy();
  // 사용할 줄에는 틀과 판, 쓰지 않는 줄에는 이름뿐
  expect(within(web).getByText("개발 템플릿 · v2")).toBeTruthy();
  expect(
    within(within(b).getByRole("button", { name: "발표 자료 프리셋, 쓰지 않음" })).queryByText(/템플릿 · v/),
  ).toBeNull();
  const lists = within(b).getAllByRole("list");
  expect(lists.map((list) => within(list).getAllByRole("button").length)).toEqual([4, 1]);
});

it("같은 용도에 큐브 여섯 개를 배정하면 실행 범위별로 한 번씩 표시한다", async () => {
  const s = good();
  const plan = s.cubes[1]!.settings[0]!;
  for (const [i, cube] of s.cubes.entries()) {
    cube.settings = [{ ...plan, stage: i < 3 ? plan.stage : "all" }];
    cube.current = 0;
  }
  renderNow(s);
  const row = within(await bar()).getByRole("button", { name: /^웹 앱 개발 프리셋/ });
  expect([...row.querySelectorAll(".pcu")].map((group) => group.textContent)).toEqual(["ABC기획만", "DEF전체 과정"]);
});

it("보관함이 없으면 그 머리를 숨긴다", async () => {
  const s = good();
  s.cubes[3]!.settings.push({ usage: "u4", stage: "all" });
  s.usages.find((u) => u.id === "u4")!.inRotation = true;
  renderNow(s);
  const b = await bar();
  expect(within(b).getByText("큐브 전환 목록").closest(".psh")!.textContent).toBe("큐브 전환 목록5");
  expect(within(b).queryByText("보관함")).toBeNull();
});

it("담은 프리셋이 없으면 안내를 보인다", async () => {
  const s = good();
  for (const c of s.cubes) c.settings = [];
  for (const u of s.usages) u.inRotation = false;
  renderNow(s);
  const b = await bar();
  expect(within(b).getByText("큐브 전환 목록이 비어 있어요. 보관함에서 프리셋을 추가할 수 있어요.")).toBeTruthy();
  expect(within(b).getByText("보관함").closest(".psh")!.textContent).toBe("보관함5");
});

it("저장한 프리셋이 없으면 만들기 단추를 보이고 누르면 프리셋 화면으로 간다", async () => {
  const s = good();
  s.usages = [];
  for (const c of s.cubes) c.settings = [];
  for (const u of s.usages) u.inRotation = false;
  renderNow(s);
  const b = await bar();
  expect(within(b).getByText("프리셋", { selector: ".psh" })).toBeTruthy();
  expect(within(b).getByText(/아직 저장한 프리셋이 없어요\./)).toBeTruthy();
  fireEvent.click(within(b).getByRole("button", { name: "프리셋 만들기" }));
  expect(screen.getByLabelText("경로").textContent).toBe("/presets");
});

it("프리셋 줄을 누르면 그 프리셋을 연 프리셋 화면으로 간다", async () => {
  renderNow(good());
  fireEvent.click(within(await bar()).getByRole("button", { name: /^웹 앱 개발 프리셋/ }));
  expect(screen.getByLabelText("경로").textContent).toBe("/presets?open=u1");
});

it("프리셋 줄에 초점이 가면 틀과 판, 과정과 맡는 AI, 담긴 큐브와 지금 줄이 말풍선에 뜬다", async () => {
  renderNow(good());
  const row = within(await bar()).getByRole("button", { name: /^웹 앱 개발 프리셋/ });
  act(() => row.focus());
  const tip = await screen.findByRole("tooltip");
  expect(within(tip).getByText("개발 틀")).toBeTruthy();
  expect(within(tip).getByText("2판")).toBeTruthy();
  expect([...tip.querySelectorAll(".pst li")].map((li) => li.textContent)).toEqual([
    "기획GPT",
    "설계GPT",
    "구현GPT",
    "검토GPT",
  ]);
  expect(tip.textContent).not.toContain("Claude Code");
  expect([...tip.querySelectorAll(".pcu")].map((c) => c.textContent)).toEqual(["B기획만지금", "F전체 과정지금"]);
});

it("보관함의 말풍선은 어느 전환 목록에도 없다고 알린다", async () => {
  renderNow(good());
  const row = within(await bar()).getByRole("button", { name: "발표 자료 프리셋, 쓰지 않음" });
  act(() => row.focus());
  expect(within(await screen.findByRole("tooltip")).getByText(/보관함에 있어/)).toBeTruthy();
});

it("프리셋 줄에 올리면 담긴 큐브가 밝아진다", async () => {
  vi.useFakeTimers();
  try {
    renderNow(good());
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
    const row = within(screen.getByRole("complementary", { name: "프리셋" })).getByRole("button", {
      name: /^웹 앱 개발 프리셋/,
    });
    fireEvent.mouseOver(row);
    expect([...document.querySelectorAll(".cube.hot")].map((e) => (e as HTMLElement).dataset.cube)).toEqual(["B", "F"]);
    fireEvent.mouseOut(row, { relatedTarget: document.body });
    expect(document.querySelectorAll(".cube.hot")).toHaveLength(0);
  } finally {
    vi.useRealTimers();
  }
});

it("홈에서 작은 작업과 큰 작업의 템플릿 이름과 버전을 표시한다", async () => {
  const s = good();
  const u = structuredClone(s.usages[0]!);
  u.id = "u9";
  u.name = "오타 고치기";
  u.frame = "quick";
  u.stages = [{ ...u.stages[0]!, key: "do", title: "바로 하기" }];
  s.usages.push(u);
  s.cubes[3]!.settings.push({ usage: "u9", stage: "all" });
  renderNow(s);
  const b = await bar();
  const row = within(b).getByRole("button", { name: /^오타 고치기 프리셋/ });
  expect(within(row).getByText("간단 템플릿 · v2")).toBeTruthy();
  expect(
    within(within(b).getByRole("button", { name: /^웹 앱 개발 프리셋/ })).getByText("개발 템플릿 · v2"),
  ).toBeTruthy();
});
