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
    <MemoryRouter initialEntries={["/home"]}>
      <App api={createFakeApi(s).api} />
      <Where />
    </MemoryRouter>,
  );
}
const good = () => structuredClone(FIXTURES.good!);
const bar = () => screen.findByRole("complementary", { name: "프리셋" });

it("사용할 프리셋과 쓰지 않는 프리셋이 따로 묶인다", async () => {
  renderNow(good());
  const b = await bar();
  expect(within(b).getByText("사용할 프리셋").closest(".psh")!.textContent).toBe("사용할 프리셋4");
  expect(within(b).getByText("쓰지 않는 프리셋").closest(".psh")!.textContent).toBe("쓰지 않는 프리셋1");
  const web = within(b).getByRole("button", {
    name: "웹 앱 개발 프리셋, 큐브 B에 기획만, 지금, 큐브 F에 전체 과정, 지금",
  });
  expect(within(b).getByRole("button", { name: "발표 자료 프리셋, 쓰지 않음" })).toBeTruthy();
  // 사용할 줄에는 틀과 판, 쓰지 않는 줄에는 이름뿐
  expect(within(web).getByText("개발 틀, 2판")).toBeTruthy();
  expect(within(within(b).getByRole("button", { name: "발표 자료 프리셋, 쓰지 않음" })).queryByText(/틀,/)).toBeNull();
  expect(within(b).getAllByRole("button")).toHaveLength(5);
});

it("쓰지 않는 프리셋이 없으면 그 머리를 숨긴다", async () => {
  const s = good();
  s.cubes[3]!.settings.push({ usage: "u4", stage: "all" });
  renderNow(s);
  const b = await bar();
  expect(within(b).getByText("사용할 프리셋").closest(".psh")!.textContent).toBe("사용할 프리셋5");
  expect(within(b).queryByText("쓰지 않는 프리셋")).toBeNull();
});

it("담은 프리셋이 없으면 안내를 보인다", async () => {
  const s = good();
  for (const c of s.cubes) c.settings = [];
  renderNow(s);
  const b = await bar();
  expect(within(b).getByText("큐브에 담은 프리셋이 없어요. 프리셋을 열어 큐브에 담으면 여기로 올라와요.")).toBeTruthy();
  expect(within(b).getByText("쓰지 않는 프리셋").closest(".psh")!.textContent).toBe("쓰지 않는 프리셋5");
});

it("저장한 프리셋이 없으면 만들기 단추를 보이고 누르면 프리셋 화면으로 간다", async () => {
  const s = good();
  s.usages = [];
  for (const c of s.cubes) c.settings = [];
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

it("쓰지 않는 프리셋의 말풍선은 어느 전환 목록에도 없다고 알린다", async () => {
  renderNow(good());
  const row = within(await bar()).getByRole("button", { name: "발표 자료 프리셋, 쓰지 않음" });
  act(() => row.focus());
  expect(within(await screen.findByRole("tooltip")).getByText(/쓰지 않는 프리셋이에요/)).toBeTruthy();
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

it("저장한 작은 작업 프리셋은 틀 글이 간단이고 큰 작업은 개발 틀 그대로다", async () => {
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
  expect(within(row).getByText("간단, 2판")).toBeTruthy();
  expect(within(within(b).getByRole("button", { name: /^웹 앱 개발 프리셋/ })).getByText("개발 틀, 2판")).toBeTruthy();
});
