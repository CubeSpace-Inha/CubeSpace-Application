import "./dialogSetup";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

afterEach(cleanup);

function renderPresets(scn: string | Snapshot, path = "/presets") {
  const fake = createFakeApi(typeof scn === "string" ? FIXTURES[scn]! : scn);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  return fake;
}
const lib = () => screen.findByRole("complementary", { name: "프리셋 목록" });
const sheet = () => screen.findByRole("complementary", { name: "프리셋" });
const range = async () => within(await sheet()).getByRole("group", { name: "담을 범위" });
const pipe = async () => within(await sheet()).getByRole("group", { name: "과정" });
const status = () => screen.getByRole("status").textContent;

it("목록이 두 묶음이고 수가 맞는다", async () => {
  renderPresets("good");
  const l = await lib();
  expect(within(l).getByRole("heading", { name: "큐브 전환 목록 4" })).toBeTruthy();
  expect(within(l).getByRole("heading", { name: "보관함 1" })).toBeTruthy();
  // 최근에 저장한 것이 먼저, 쓰지 않는 줄에는 큐브 글자가 없다
  const rows = within(l).getAllByRole("button", { name: / 프리셋, / });
  expect(rows.map((r) => r.querySelector("b")!.textContent)).toEqual([
    "웹 앱 개발",
    "강의 슬라이드",
    "버그 고치기",
    "API 서버",
    "발표 자료",
  ]);
  expect(rows[4]!.querySelectorAll(".ct")).toHaveLength(0);
  expect(rows[0]!.querySelectorAll(".ct")).toHaveLength(2); // B, F
});

it("?open=으로 온 프리셋이 열려 있다", async () => {
  renderPresets("good", "/presets?open=u4");
  const sh = await sheet();
  expect(within(sh).getByText("발표 자료")).toBeTruthy();
  expect(
    within(await lib())
      .getByRole("button", { name: /^발표 자료 프리셋/ })
      .getAttribute("aria-current"),
  ).toBe("true");
  expect(screen.getByText(/‘발표 자료’ 1판을 열었어요/)).toBeTruthy();
});

it("목록의 줄을 누르면 그 프리셋이 열린다", async () => {
  renderPresets("good");
  expect(within(await sheet()).getByText("용도를 입력하면 여기에 프리셋 초안이 표시돼요.")).toBeTruthy();
  fireEvent.click(within(await lib()).getByRole("button", { name: /^웹 앱 개발 프리셋/ }));
  const sh = await sheet();
  expect(within(sh).getByText("웹 앱 개발")).toBeTruthy();
  expect(within(sh).getByText("개발 틀 · 2판")).toBeTruthy();
});

it("담으면 사용할 묶음으로 올라가고 알린다", async () => {
  renderPresets("good", "/presets?open=u4");
  fireEvent.click(within(await range()).getByRole("button", { name: "기획" }));
  fireEvent.click(screen.getByRole("button", { name: "큐브 C" }));
  expect(await screen.findByRole("heading", { name: "큐브 전환 목록 5" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: /보관함/ })).toBeNull();
  expect(status()).toBe("큐브 C에 ‘발표 자료’ 프리셋을 담았어요. 범위는 기획만");
  expect(screen.getByRole("button", { name: "큐브 C" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "큐브 C" }).textContent).toContain("기획만");
});

it("범위를 고르지 않으면 전체 과정으로 담는다", async () => {
  renderPresets("good", "/presets?open=u4");
  expect(
    within(await range())
      .getByRole("button", { name: "전체 과정" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "큐브 C" }));
  expect(await screen.findByRole("heading", { name: "큐브 전환 목록 5" })).toBeTruthy();
  expect(status()).toBe("큐브 C에 ‘발표 자료’ 프리셋을 담았어요. 범위는 전체 과정");
});

it("마지막 배정을 해제해도 공유 목록에 남는다", async () => {
  renderPresets("good", "/presets?open=u5");
  fireEvent.click(await screen.findByRole("button", { name: "큐브 E" }));
  expect(await screen.findByRole("heading", { name: "큐브 전환 목록 4" })).toBeTruthy();
  expect(status()).toBe("큐브 E에서 ‘API 서버’ 프리셋을 뺐어요");
});

it("같은 프리셋의 다른 범위는 교체하고 같은 범위를 다시 누르면 뺀다", async () => {
  const fake = renderPresets("good", "/presets?open=u1"); // B는 기획만, F는 전체 과정
  fireEvent.click(await screen.findByRole("button", { name: "큐브 B" }));
  expect((await fake.api.getSnapshot()).cubes[1]!.settings).toEqual([{ usage: "u1", stage: "all" }]);
  fireEvent.click(await screen.findByRole("button", { name: "큐브 B" }));
  expect(await screen.findByRole("heading", { name: "큐브 전환 목록 4" })).toBeTruthy();
  expect(status()).toBe("큐브 B에서 ‘웹 앱 개발’ 프리셋을 뺐어요");
});

it("큐브 단추는 등록한 큐브만이고 아래 글이 담긴 범위, 다른 프리셋 이름, 비어 있음이다", async () => {
  renderPresets("three", "/presets?open=u4");
  const sh = await sheet();
  const cubes = within(sh)
    .getAllByRole("button", { name: /^큐브 [A-F]$/ })
    .map((b) => [b.getAttribute("aria-label"), b.querySelector("small")!.textContent]);
  expect(cubes).toEqual([
    ["큐브 A", "버그 고치기"],
    ["큐브 B", "웹 앱 개발"],
    ["큐브 C", "비어 있음"],
  ]);
});

it("담긴 큐브 단추는 눌린 모양이고 범위가 보인다", async () => {
  renderPresets("good", "/presets?open=u1");
  const b = await screen.findByRole("button", { name: "큐브 B" });
  expect(b.getAttribute("aria-pressed")).toBe("true");
  expect(b.querySelector("small")!.textContent).toBe("기획만");
  expect(screen.getByRole("button", { name: "큐브 F" }).querySelector("small")!.textContent).toBe("전체 과정");
  expect(screen.getByRole("button", { name: "큐브 A" }).getAttribute("aria-pressed")).toBe("false");
});

it("지우기는 두 번 눌러야 한다", async () => {
  renderPresets("good", "/presets?open=u4");
  fireEvent.click(await screen.findByRole("button", { name: "프리셋 지우기" }));
  expect(screen.getByRole("button", { name: "한 번 더 누르면 지워요" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "보관함 1" })).toBeTruthy(); // 아직 안 지워졌다
  fireEvent.click(screen.getByRole("button", { name: "한 번 더 누르면 지워요" }));
  expect(await screen.findByRole("heading", { name: "큐브 전환 목록 4" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: /보관함/ })).toBeNull();
  expect(status()).toBe("‘발표 자료’ 프리셋을 지웠어요. 담았던 큐브에서도 빠져요");
  // 지운 뒤에는 목록의 첫 줄이 열린다
  expect(within(await sheet()).getByText("웹 앱 개발")).toBeTruthy();
});

it("다른 프리셋으로 옮기면 지우기 준비가 풀린다", async () => {
  renderPresets("good", "/presets?open=u4");
  fireEvent.click(await screen.findByRole("button", { name: "프리셋 지우기" }));
  fireEvent.click(within(await lib()).getByRole("button", { name: /^웹 앱 개발 프리셋/ }));
  expect(screen.getByRole("button", { name: "프리셋 지우기" })).toBeTruthy();
});

it("저장한 프리셋이 없어도 새 프리셋과 스킬 아카이브를 열 수 있다", async () => {
  const s = structuredClone(FIXTURES.good!);
  s.usages = [];
  for (const c of s.cubes) c.settings = [];
  for (const u of s.usages) u.inRotation = false;
  renderPresets(s);
  const l = await lib();
  expect(within(l).getByText("아직 저장한 프리셋이 없어요.")).toBeTruthy();
  expect(within(l).queryByRole("heading", { name: /큐브 전환 목록/ })).toBeNull();
  expect(
    within(l)
      .getAllByRole("button")
      .map((b) => b.textContent),
  ).toEqual(["새 프리셋", "스킬 아카이브", "AI 템플릿"]);
});

it("저장한 것은 있는데 사용할 것이 없으면 사용할 묶음 자리에 안내가 선다", async () => {
  const s = structuredClone(FIXTURES.good!);
  for (const c of s.cubes) c.settings = [];
  for (const u of s.usages) u.inRotation = false;
  renderPresets(s);
  const l = await lib();
  expect(within(l).getByRole("heading", { name: "큐브 전환 목록 0" })).toBeTruthy();
  expect(within(l).getByText("큐브 전환 목록이 비어 있어요. 보관함에서 프리셋을 추가할 수 있어요.")).toBeTruthy();
  expect(within(l).getByRole("heading", { name: "보관함 5" })).toBeTruthy();
});

it("과정을 누르면 그 과정의 할 일과 스킬이 보인다", async () => {
  renderPresets("good", "/presets?open=u1");
  const p = await pipe();
  expect(within(p).getAllByRole("button")).toHaveLength(4);
  // 처음에는 기획: 읽기만 한다
  const sh = await sheet();
  expect(within(sh).getByText("읽기만 해요")).toBeTruthy();
  expect(within(sh).getByRole("button", { name: /^미리보기 모델/ })).toBeTruthy();
  expect(within(sh).getByText("스킬 없음")).toBeTruthy();
  fireEvent.click(within(p).getByRole("button", { name: /구현/ }));
  expect(within(sh).getByText("파일을 고쳐요")).toBeTruthy();
  expect(within(sh).getByText("frontend-design")).toBeTruthy(); // 스킬 id가 아니라 이름
  expect(within(sh).queryByText("스킬 없음")).toBeNull();
  expect(within(p).getByRole("button", { name: /구현/ }).getAttribute("aria-pressed")).toBe("true");
  expect(within(p).getByRole("button", { name: /기획/ }).getAttribute("aria-pressed")).toBe("false");
});

it("범위 단추와 과정 단추는 이름이 겹쳐도 각자 묶음 안에서 찾는다", async () => {
  renderPresets("good", "/presets?open=u1");
  expect(within(await range()).getAllByRole("button")).toHaveLength(5); // 전체 과정 + 과정 넷
  expect(within(await pipe()).getAllByRole("button")).toHaveLength(4);
  expect(within(await range()).getByRole("button", { name: "기획" })).toBeTruthy();
  expect(within(await pipe()).getByRole("button", { name: /기획/ })).toBeTruthy();
});

it("새 상태가 와도 열어 둔 프리셋 · 고른 범위 · 고른 과정이 그대로다", async () => {
  const { push } = renderPresets("good", "/presets?open=u4");
  fireEvent.click(within(await range()).getByRole("button", { name: "검토" }));
  fireEvent.click(within(await pipe()).getByRole("button", { name: /자료 조사/ }));
  fireEvent.click(await screen.findByRole("button", { name: "프리셋 지우기" })); // 지우기 준비
  const next = structuredClone(FIXTURES.good!);
  next.cubes[0]!.battPct = 55; // 스냅샷은 자주 온다
  act(() => push(next));
  const sh = await sheet();
  expect(within(sh).getByText("발표 자료")).toBeTruthy();
  expect(
    within(await range())
      .getByRole("button", { name: "검토" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(
    within(await pipe())
      .getByRole("button", { name: /자료 조사/ })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByRole("button", { name: "한 번 더 누르면 지워요" })).toBeTruthy();
});

it("열어 둔 프리셋이 밖에서 지워지면 안내로 돌아간다", async () => {
  const { push } = renderPresets("good", "/presets?open=u4");
  await sheet();
  const next = structuredClone(FIXTURES.good!);
  next.usages = next.usages.filter((u) => u.id !== "u4");
  act(() => push(next));
  expect(within(await sheet()).getByText("프리셋을 골라 보세요", { exact: false })).toBeTruthy();
});

it("저장한 작은 작업 프리셋은 목록 줄 이름에 간단이 들어간다", async () => {
  const s = structuredClone(FIXTURES.good!);
  const u = structuredClone(s.usages[0]!);
  u.inRotation = false;
  u.id = "u9";
  u.name = "오타 고치기";
  u.frame = "quick";
  u.stages = [{ ...u.stages[0]!, key: "do", title: "바로 하기" }];
  s.usages.push(u);
  renderPresets(s);
  const l = await lib();
  expect(within(l).getByRole("button", { name: "오타 고치기 프리셋, 간단 2판, 쓰지 않음" })).toBeTruthy();
  expect(within(l).getByRole("button", { name: /^웹 앱 개발 프리셋, 개발 틀 2판/ })).toBeTruthy();
});

it("저장한 작은 작업 프리셋의 칸에는 과정이 하나이고 범위 고르기가 없다", async () => {
  const s = structuredClone(FIXTURES.good!);
  const u = structuredClone(s.usages[0]!);
  u.id = "u9";
  u.name = "오타 고치기";
  u.frame = "quick";
  u.stages = [{ ...u.stages[0]!, key: "do", title: "바로 하기" }];
  s.usages.push(u);
  renderPresets(s, "/presets?open=u9");
  const sh = await sheet();
  expect(within(sh).getByText(/^간단 · \d+판$/)).toBeTruthy();
  expect(within(sh).queryByRole("group", { name: "담을 범위" })).toBeNull();
  expect(within(await pipe()).getAllByRole("button")).toHaveLength(1);
});

it.each(["/presets", "/presets?open=u1"])("%s에서 CLI 전환 없이 바로 대화로 편집한다", async (path) => {
  renderPresets("good", path);
  const talk = await screen.findByRole("region", { name: "대화" });
  expect(within(talk).getByRole("textbox")).toBeTruthy();
  expect(screen.queryByRole("group", { name: "작업 방식" })).toBeNull();
  expect(screen.queryByRole("button", { name: "CLI" })).toBeNull();
});

// #48 스킬 아카이브: 조건을 바꾸면 목록이 맨 위에서 시작한다
it("스킬 아카이브에서 용도 · 설치 상태 · 검색을 바꾸면 목록 스크롤이 맨 위로 간다", async () => {
  renderPresets("good");
  fireEvent.click(within(await lib()).getByRole("button", { name: "스킬 아카이브" }));
  const results = await screen.findByRole("group", { name: "넣을 스킬" });
  const categories = within(screen.getByRole("group", { name: "용도 분류" })).getAllByRole("button");
  results.scrollTop = 500;
  fireEvent.click(categories[1]!);
  expect(results.scrollTop).toBe(0);
  results.scrollTop = 500;
  fireEvent.click(categories[0]!);
  expect(results.scrollTop).toBe(0);
  results.scrollTop = 500;
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "design" } });
  expect(results.scrollTop).toBe(0);
});

it("AI 템플릿은 프리셋 화면 위에 팝업으로 뜨고 닫기 · Esc로 닫힌다", async () => {
  renderPresets("good");
  fireEvent.click(within(await lib()).getByRole("button", { name: "AI 템플릿" }));
  const dialog = screen.getByRole("dialog", { name: "AI 템플릿" });
  expect((dialog as HTMLDialogElement).open).toBe(true);
  expect(await lib()).toBeTruthy();
  fireEvent.click(within(dialog).getByRole("button", { name: "닫기" }));
  expect(screen.queryByRole("dialog", { name: "AI 템플릿" })).toBeNull();
  fireEvent.click(within(await lib()).getByRole("button", { name: "AI 템플릿" }));
  fireEvent(screen.getByRole("dialog", { name: "AI 템플릿" }), new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog", { name: "AI 템플릿" })).toBeNull();
});

it("시트는 용도 → 작업 설정 → 일하는 태도 → 과정 → 큐브에 담기 순서이고 이름 줄에는 바로가기가 없다", async () => {
  renderPresets("good", "/presets?open=u4");
  const sh = await sheet();
  const heads = [...sh.querySelectorAll("h4")].map((h) => h.textContent);
  const at = (t: string) => heads.indexOf(t);
  expect(at("용도")).toBeGreaterThanOrEqual(0);
  expect(at("용도")).toBeLessThan(at("작업 설정"));
  expect(at("작업 설정")).toBeLessThan(at("일하는 태도"));
  expect(at("일하는 태도")).toBeLessThan(at("과정"));
  expect(at("과정")).toBeLessThan(at("큐브에 담기"));
  expect(within(sh).queryByRole("button", { name: "큐브에 담기로 가기" })).toBeNull();
});

it("이름 줄 아래는 틀과 판만 보인다", async () => {
  renderPresets("good", "/presets?open=u4");
  const sh = await sheet();
  const small = sh.querySelector(".sh small")!;
  expect(small.textContent).toBe("강의자료 틀 · 1판");
  expect(small.querySelector("button")).toBeNull();
  expect(within(sh).queryByRole("button", { name: "보관함으로 이동" })).toBeNull();
  expect(within(sh).queryByRole("button", { name: "큐브 전환 목록에 추가" })).toBeNull();
});

it("작업 설정 기본값은 자동으로 보인다", async () => {
  renderPresets("good", "/presets?open=u4");
  const sh = await sheet();
  const dl = within(sh).getByRole("heading", { name: "작업 설정" }).closest(".presetWork")!.querySelector("dl")!;
  const val = (term: string) => within(dl).getByText(term).nextElementSibling!.textContent;
  expect(val("모델")).toBe("자동 단계마다 골라요");
  expect(val("생각 세기")).toBe("자동 단계마다 골라요");
  expect(val("작업 폴더")).toBe("자동");
  expect(val("그 밖")).toBe("자동 제한 시간 · 웹 검색 · 스킬 연결");
  expect(within(sh).queryByRole("button", { name: "바꾸기" })).toBeNull(); // 저장한 프리셋은 고치기 전에는 못 바꾼다
});
