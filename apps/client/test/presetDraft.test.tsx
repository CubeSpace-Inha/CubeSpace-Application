import "./dialogSetup";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReviewItem, Snapshot } from "@cubespace/protocol";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

// 이 파일의 시험은 모두 가짜 시계로 돈다(과정 줄이 0.75초마다 끝나므로). 끝나면 진짜 시계로 돌려 놓는다
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const PURPOSE = "파이썬으로 통계 내기";
const settle = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
// 줄 타이머는 그릴 때마다 다음 것을 거므로 한 줄씩 시간을 보낸다
const lines = async (n: number) => {
  for (let i = 0; i < n; i++) await tick(750);
};

async function renderPresets(scn: string | Snapshot = "good", path = "/presets") {
  const fake = createFakeApi(typeof scn === "string" ? FIXTURES[scn]! : scn);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  await settle();
  return fake;
}
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const review = async () => {
  press("검토하기");
  await settle();
};
const status = () => screen.getByRole("status").textContent;
const sheet = () => screen.getByRole("complementary", { name: "프리셋" });
const lib = () => screen.getByRole("complementary", { name: "프리셋 목록" });
const steps = () => within(screen.getByRole("list", { name: "만든 과정" })).getAllByRole("listitem");
const done = () => steps().filter((li) => li.className.includes("done")).length;
const nameBox = () => screen.getByRole("textbox", { name: "프리셋 이름" }) as HTMLInputElement;

// 새 프리셋 → 용도 보내기 → 과정 줄이 모두 끝날 때까지
async function finished(scn: string | Snapshot = "good") {
  const fake = await renderPresets(scn);
  press("새 프리셋");
  type("용도", PURPOSE);
  press("보내기");
  await settle();
  await lines(5);
  return fake;
}
const pickSkill = (name: string) => {
  press("스킬 넣기");
  fireEvent.click(
    within(screen.getByRole("group", { name: "넣을 스킬" })).getByRole("checkbox", { name: `${name} 선택` }),
  );
  press("적용");
};

it("홈에서 AI를 처음 열면 용도 입력에 초점이 있고 작업 크기만 고를 수 있다", async () => {
  const fake = await renderPresets("good", "/home");
  const generate = vi.spyOn(fake.api, "draftUsage");
  fireEvent.click(within(screen.getByRole("navigation", { name: "화면" })).getByRole("button", { name: "AI 프리셋" }));
  expect(screen.getByText(/어떤 일에 쓸 프리셋을 만들까요/)).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "용도" }));
  expect(screen.getByRole("group", { name: "견본 용도" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "작업 크기: 큰 작업" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "작업 설정" })).toBeNull();
  expect(generate).not.toHaveBeenCalled();
});

it("숨겼거나 모르는 틀의 견본 용도 단추는 없다", async () => {
  const hidden = structuredClone(FIXTURES.good!);
  hidden.frames = hidden.frames.map((f) => (f.id === "lecture" ? { ...f, hidden: true } : f));
  const gone = structuredClone(FIXTURES.good!);
  gone.frames = gone.frames.filter((f) => f.id !== "lecture");
  for (const s of [hidden, gone]) {
    await renderPresets(s);
    press("새 프리셋");
    expect(screen.getByRole("button", { name: "React와 TypeScript로 만드는 웹 앱 개발" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "대학 강의에 쓸 슬라이드 자료 만들기" })).toBeNull();
    cleanup();
  }
});

it("용도를 보내면 과정 줄이 0.75초마다 하나씩 끝난다", async () => {
  await renderPresets();
  press("새 프리셋");
  type("용도", PURPOSE);
  press("보내기");
  await settle();
  expect(done()).toBe(0);
  await tick(750);
  expect(done()).toBe(1);
  expect((screen.getByRole("button", { name: "보내기" }) as HTMLButtonElement).disabled).toBe(true);
  await lines(4);
  expect(done()).toBe(5);
  expect(screen.getByRole("region", { name: "검토 결과" })).toBeTruthy();
  expect(nameBox().value).toBe(PURPOSE);
  expect((screen.getByRole("button", { name: "보내기" }) as HTMLButtonElement).disabled).toBe(false);
});

it("과정을 맡는 AI는 GPT로 보인다", async () => {
  await finished();
  expect(within(screen.getByRole("list", { name: "만든 과정" })).getAllByText(/GPT가 맡아요/)).toHaveLength(4);
  expect(
    within(sheet())
      .getByRole("button", { name: /^미리보기 모델/ })
      .getAttribute("aria-haspopup"),
  ).toBe("listbox");
});

it("화면을 떠나면 줄 타이머가 멈추고, 돌아오면 이어서 간다", async () => {
  await renderPresets();
  press("새 프리셋");
  type("용도", PURPOSE);
  press("보내기");
  await settle();
  await lines(2);
  expect(done()).toBe(2);
  press("홈");
  await tick(10_000);
  fireEvent.click(within(screen.getByRole("navigation", { name: "화면" })).getByRole("button", { name: "AI 프리셋" }));
  expect(done()).toBe(2); // 떠나 있는 동안은 가지 않았다
  await tick(750);
  expect(done()).toBe(3);
  expect(vi.getTimerCount()).toBeGreaterThan(0);
});

it("새 프리셋을 다시 누르면 돌던 타이머가 멈추고 늦게 온 초안은 버린다", async () => {
  const fake = await renderPresets();
  let late!: (d: Awaited<ReturnType<typeof fake.api.draftUsage>>) => void;
  const real = fake.api.draftUsage;
  fake.api.draftUsage = () => new Promise((res) => (late = res));
  press("새 프리셋");
  type("용도", PURPOSE);
  press("보내기");
  press("새 프리셋"); // 초안이 오기 전에 다시 시작
  late(await real(PURPOSE, "big"));
  await settle();
  await lines(6);
  expect(screen.queryByRole("list", { name: "만든 과정" })).toBeNull();
  expect(within(lib()).queryByRole("heading", { name: "만드는 중" })).toBeNull();
  expect(screen.getByText(/어떤 일에 쓸 프리셋을 만들까요/)).toBeTruthy();
});

it("초안을 만들지 못하면 알리고 다시 보낼 수 있다", async () => {
  const fake = await renderPresets();
  fake.api.draftUsage = () => Promise.reject(new Error("지금은 만들 수 없어요"));
  press("새 프리셋");
  type("용도", PURPOSE);
  press("보내기");
  await settle();
  expect(status()).toBe("지금은 만들 수 없어요");
  expect(screen.getByText("초안을 만들지 못했어요. 다시 보내 주세요.")).toBeTruthy();
  expect((screen.getByRole("button", { name: "보내기" }) as HTMLButtonElement).disabled).toBe(false);
});

it("기본 설정으로 초안을 만들고 프리셋에서 변경한 설정을 검토·저장·재편집한다", async () => {
  const fake = await renderPresets();
  const generate = vi.spyOn(fake.api, "draftUsage");
  type("용도", PURPOSE);
  press("보내기");
  await settle();
  await lines(5);
  expect(generate).toHaveBeenCalledWith(PURPOSE, "big");
  press("바꾸기");
  await settle();
  const choose = (name: string, value: string) =>
    fireEvent.change(screen.getByRole("combobox", { name }), { target: { value } });
  choose("모델", "preview");
  choose("생각 세기", "high");
  choose("스킬 연결", "manual");
  choose("파일 권한", "read");
  type("작업 폴더", "/workspace/slides");
  const settings = {
    model: "preview",
    effort: "high",
    autoSkills: false,
    readOnly: true,
    workDir: "/workspace/slides",
  };
  expect(screen.queryByRole("button", { name: "확정" })).toBeNull();
  await review();
  press("확정");
  await settle();
  const saved = (await fake.api.getSnapshot()).usages.at(-1)!;
  expect(saved.runSettings).toEqual(settings);
  expect(saved.stages.every((st) => st.access === "read")).toBe(true);
  press("고치기");
  press("바꾸기");
  await settle();
  expect(screen.getByDisplayValue("/workspace/slides")).toBeTruthy();
  await review();
  choose("생각 세기", "low");
  expect(screen.queryByRole("button", { name: "확정" })).toBeNull();
});

it("견본 용도를 누르면 그 글로 보낸다", async () => {
  await renderPresets();
  press("새 프리셋");
  const first = within(screen.getByRole("group", { name: "견본 용도" })).getAllByRole("button")[0]!;
  const purpose = first.textContent!;
  fireEvent.click(first);
  await settle();
  await lines(5);
  expect(screen.getByText(purpose, { selector: ".u" })).toBeTruthy();
  expect(done()).toBe(5);
});

it("저장하면 목록에 생기고, 고른 큐브에 저장 직후 담긴다", async () => {
  const fake = await finished();
  const add = vi.spyOn(fake.api, "addCubeSetting");
  press("큐브 C");
  press("확정");
  await settle();
  expect(status()).toBe(`‘${PURPOSE}’ 프리셋을 저장하고 큐브 C에 담았어요`);
  expect(screen.getByRole("heading", { name: "큐브 전환 목록 5" })).toBeTruthy();
  expect(add).toHaveBeenCalledWith(2, { usage: "u6", stage: "all" });
  // 저장한 프리셋이 열려 있고, 초안 줄은 없다
  expect(within(sheet()).getByRole("heading", { name: PURPOSE })).toBeTruthy();
  expect(within(lib()).queryByRole("heading", { name: "만드는 중" })).toBeNull();
});

it("범위를 고르면 그 범위로 담긴다", async () => {
  const fake = await finished();
  const add = vi.spyOn(fake.api, "addCubeSetting");
  press("큐브 B"); // 전체 과정에서 구현만으로 변경
  fireEvent.click(within(screen.getByRole("group", { name: "담을 범위" })).getByRole("button", { name: "구현" }));
  press("큐브 B");
  expect(screen.getByRole("button", { name: "큐브 B" }).textContent).toContain("구현만");
  press("확정");
  await settle();
  expect(add).toHaveBeenCalledWith(1, { usage: "u6", stage: "implement" });
  expect((await fake.api.getSnapshot()).cubes[1]!.settings).toEqual([{ usage: "u6", stage: "implement" }]);
});

it("큐브를 고르지 않아도 새 프리셋을 확정하면 전환 목록에 생긴다", async () => {
  await finished();
  press("확정");
  await settle();
  expect(status()).toBe(`‘${PURPOSE}’ 프리셋을 저장했어요`);
  expect(screen.getByRole("heading", { name: "큐브 전환 목록 5" })).toBeTruthy();
  expect(
    within(lib()).getByRole("button", { name: new RegExp(`^${PURPOSE} 프리셋, .*현재 배정된 큐브 없음$`) }),
  ).toBeTruthy();
});

it("같은 이름이면 저장하지 않고 알리며 초안이 남는다", async () => {
  await finished();
  fireEvent.change(nameBox(), { target: { value: "웹 앱 개발" } });
  await review();
  press("확정");
  await settle();
  expect(status()).toBe("같은 이름의 프리셋이 있어요. 이름을 바꿀 수 있어요".replace("바꿀 수 있어요", "바꿔 주세요"));
  expect(nameBox().value).toBe("웹 앱 개발");
  expect(within(lib()).getByRole("heading", { name: "만드는 중" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "보관함 1" })).toBeTruthy(); // 늘지 않았다
});

it("저장한 뒤 담다가 하나가 실패해도 다시 저장하지 않고 그 큐브를 알린다", async () => {
  const fake = await finished();
  const save = vi.spyOn(fake.api, "saveUsage");
  const add = fake.api.addCubeSetting;
  fake.api.addCubeSetting = (slot, line) => (slot === 2 ? Promise.reject(new Error("안 돼요")) : add(slot, line));
  press("큐브 A");
  press("큐브 C");
  press("확정");
  await settle();
  expect(status()).toBe("큐브 C에는 담지 못했어요");
  expect(save).toHaveBeenCalledTimes(1);
  // 저장된 프리셋이 열려 있고 A에는 담겼다
  expect(within(sheet()).getByRole("heading", { name: PURPOSE })).toBeTruthy();
  expect(screen.getByRole("button", { name: "큐브 A" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "큐브 C" }).getAttribute("aria-pressed")).toBe("false");
  // 사용자가 다시 담으면 된다(이번에는 저장 없이)
  fake.api.addCubeSetting = add;
  press("큐브 C");
  await settle();
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "큐브 C" }).getAttribute("aria-pressed")).toBe("true");
});

it("담기 직전에 그 자리의 큐브가 달라졌으면 그 큐브는 건너뛰고 알린다", async () => {
  const fake = await finished();
  const add = vi.spyOn(fake.api, "addCubeSetting");
  press("큐브 A");
  press("큐브 C");
  const next = structuredClone(FIXTURES.good!);
  next.cubes[2]!.mac4 = "ZZ:99"; // 다른 큐브가 C 자리에 등록됐다
  act(() => fake.push(next));
  press("확정");
  await settle();
  expect(status()).toBe("큐브 C에는 담지 못했어요");
  expect(add).toHaveBeenCalledTimes(1);
  expect(add).toHaveBeenCalledWith(0, expect.objectContaining({ stage: "all" }));
});

it("고치기는 초안으로 불러오고 저장하면 판이 하나 오른다", async () => {
  await renderPresets("good", "/presets?open=u4");
  press("고치기");
  expect(within(lib()).getByRole("heading", { name: "고치는 중" })).toBeTruthy();
  expect(screen.getByText(/‘발표 자료’ 1판을 불러왔어요/)).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "프리셋 이름" })).toBeTruthy();
  fireEvent.click(within(screen.getByRole("group", { name: "과정" })).getByRole("button", { name: /기획/ }));
  fireEvent.change(screen.getByRole("textbox", { name: "기획 할 일 1" }), { target: { value: "목표를 한 줄로" } });
  fireEvent.blur(screen.getByRole("textbox", { name: "기획 할 일 1" }));
  await review();
  press("확정");
  await settle();
  expect(status()).toBe("‘발표 자료’ 프리셋을 2판으로 저장했어요");
  const row = within(lib()).getByRole("button", { name: /^발표 자료 프리셋/ });
  expect(row.querySelector("small")!.textContent).toContain("2판");
  expect(row.querySelector("small")!.textContent).toContain("강의자료 틀");
  expect(within(sheet()).getByText("목표를 한 줄로", { selector: "p" })).toBeTruthy();
  expect(within(sheet()).getByRole("button", { name: "고치기" })).toBeTruthy();
});

it("고치는 중인 초안에서 큐브를 고르면 그 프리셋에 바로 담긴다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  const save = vi.spyOn(fake.api, "saveUsage");
  press("고치기");
  press("큐브 C");
  await settle();
  expect(status()).toBe("큐브 C에 ‘발표 자료’ 프리셋을 담았어요. 범위는 전체 과정");
  expect(save).not.toHaveBeenCalled();
});

it("저장한 프리셋에서 스킬을 넣으면 새 초안에만 보인다", async () => {
  await renderPresets("good", "/presets?open=u4");
  expect(screen.getByRole("button", { name: "스킬 넣기" }).getAttribute("aria-expanded")).toBe("false");
  pickSkill("frontend-design"); // 이미 받은 스킬
  await settle();
  expect(screen.getByRole("button", { name: "검토하기" })).toBeTruthy();
  expect(within(lib()).getByRole("button", { name: /^발표 자료 프리셋, 강의자료 틀 1판/ })).toBeTruthy();
  expect(screen.queryByRole("group", { name: "넣을 스킬" })).toBeNull();
  expect(within(sheet()).getByText("frontend-design")).toBeTruthy();
});

it("저장한 단계에서 스킬을 빼면 초안에서 빠지고 확정 뒤에 판이 오른다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  fireEvent.click(within(screen.getByRole("group", { name: "과정" })).getByRole("button", { name: /작성/ }));
  press("작성에서 theme-factory 빼기");
  expect(within(sheet()).getByText("스킬 없음")).toBeTruthy();
  expect((await fake.api.getSnapshot()).usages.find((u) => u.id === "u4")!.version).toBe(1);
  await review();
  press("확정");
  await settle();
  const saved = (await fake.api.getSnapshot()).usages.find((u) => u.id === "u4")!;
  expect(saved.version).toBe(2);
  expect(saved.stages.find((s) => s.title === "작성")!.skills).toEqual([]);
});

it("넣을 목록은 그 과정에 없는 스킬 전부이고 표지가 있다", async () => {
  await renderPresets("good", "/presets?open=u4");
  press("스킬 넣기");
  const rows = within(screen.getByRole("group", { name: "넣을 스킬" })).getAllByRole("button", { name: /상세 보기$/ });
  expect(rows).toHaveLength(4);
  const by = (n: string) => rows.find((r) => r.getAttribute("aria-label")!.startsWith(n))!.closest("article")!;
  expect(by("theme-factory").textContent).toContain("205,413");
  expect(within(by("theme-factory")).getByRole("img", { name: "Anthropic 공식 저장소" })).toBeTruthy();
  expect(by("theme-factory").textContent).not.toContain("anthropics/skills");
  expect(by("my-notes").textContent).toContain("내 PC");
  expect(within(by("my-notes")).queryByRole("img")).toBeNull();
  press("my-notes 상세 보기");
  expect(screen.getByText("설치됨 · 검증 안 됨")).toBeTruthy();
});

it("자동으로 연결된 스킬을 저장본에서 받아도 프리셋을 다시 수정하지 않는다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  press(/3 작성/);
  press("theme-factory 설치");
  press("받기");
  await settle();
  expect((await fake.api.getSnapshot()).skills.find((k) => k.name === "theme-factory")!.installed).toBe(true);
  expect(screen.queryByRole("button", { name: "theme-factory 설치" })).toBeNull();
  expect(screen.getByRole("button", { name: "고치기" })).toBeTruthy();
});

const withState = (state: Record<string, "hidden" | "revoked">): Snapshot => ({
  ...FIXTURES.good!,
  skills: FIXTURES.good!.skills.map((k) => (state[k.name] ? { ...k, state: state[k.name] } : k)),
});

it("스킬 넣기 목록에 숨긴 · 철회된 스킬이 없다", async () => {
  await renderPresets(withState({ "theme-factory": "hidden", "brand-guidelines": "revoked" }), "/presets?open=u4");
  press("스킬 넣기");
  const archive = within(screen.getByRole("dialog", { name: "스킬 아카이브" }));
  expect(archive.getByRole("checkbox", { name: "my-notes 선택" })).toBeTruthy();
  expect(archive.queryByRole("checkbox", { name: /theme-factory|brand-guidelines/ })).toBeNull();
});

it("철회된 스킬 칩에 철회됨이 보인다", async () => {
  const snap = withState({ "frontend-design": "revoked" });
  snap.usages = snap.usages.map((u) =>
    u.id === "u4"
      ? { ...u, stages: u.stages.map((x, i) => (i ? x : { ...x, skills: ["anthropics-skills-frontend-design"] })) }
      : u,
  );
  await renderPresets(snap, "/presets?open=u4");
  const chip = within(sheet()).getByText("frontend-design");
  expect(chip.querySelector("small")!.textContent).toBe("철회됨");
});

it("설치 필요인 스킬을 고르면 확인을 묻고 받는다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  const install = vi.spyOn(fake.api, "installSkill");
  pickSkill("theme-factory");
  const ask = screen.getByRole("dialog", { name: "스킬 받기" });
  expect(within(ask).getByText("theme-factory")).toBeTruthy();
  expect(within(ask).getByText(/github\.com\/anthropics\/skills\/tree\/.*\/skills\/theme-factory/)).toBeTruthy();
  expect(within(ask).getByText("Apache-2.0")).toBeTruthy();
  expect(install).not.toHaveBeenCalled();
  fireEvent.click(within(ask).getByRole("button", { name: "설치하고 적용" }));
  await settle();
  expect(install).toHaveBeenCalledWith("anthropics-skills-theme-factory");
  expect((await fake.api.getSnapshot()).usages.find((u) => u.id === "u4")!.version).toBe(1);
  const chip = within(sheet()).getByText("theme-factory");
  expect(chip.querySelector("small")!.textContent).toBe("스킬"); // 받았으니 설치 필요가 아니다
});

it("확인에서 그만두면 받지 않고 목록으로 돌아간다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  const install = vi.spyOn(fake.api, "installSkill");
  pickSkill("theme-factory");
  press("선택으로 돌아가기");
  expect(install).not.toHaveBeenCalled();
  expect(screen.getByRole("group", { name: "넣을 스킬" })).toBeTruthy();
});

it("단건 설치 확인을 꺼도 과정 적용 전에는 빠진 스킬을 안내한다", async () => {
  const s = structuredClone(FIXTURES.good!);
  s.settings.prefs.askInstall = false;
  const fake = await renderPresets(s, "/presets?open=u4");
  const install = vi.spyOn(fake.api, "installSkill");
  pickSkill("theme-factory");
  expect(install).not.toHaveBeenCalled();
  press("설치하고 적용");
  await settle();
  expect(screen.queryByRole("dialog", { name: "스킬 받기" })).toBeNull();
  expect(install).toHaveBeenCalledTimes(1);
  expect(within(sheet()).getByText("theme-factory")).toBeTruthy();
});

it("통신이 안 돼 받지 못하면 알리고, 스킬은 프리셋에 설치 필요로 남는다", async () => {
  const fake = await finished();
  fake.api.installSkill = () => Promise.reject(new Error("지금은 받을 수 없어요"));
  pickSkill("theme-factory");
  fireEvent.click(screen.getByRole("button", { name: "설치하고 적용" }));
  await settle();
  expect(status()).toBe("지금은 받을 수 없어요");
  const chip = within(sheet()).getByText("theme-factory");
  expect(within(chip).getByRole("button", { name: "theme-factory 설치" })).toBeTruthy();
});

it("받은 파일이 목록과 달라 받지 못하면 알리기만 하고 넣지 않는다", async () => {
  const fake = await finished();
  fake.api.installSkill = () => Promise.reject(new Error("받은 파일이 목록과 달라요"));
  pickSkill("theme-factory");
  fireEvent.click(screen.getByRole("button", { name: "설치하고 적용" }));
  await settle();
  expect(status()).toBe("받은 파일이 목록과 달라요");
  expect(within(sheet()).queryByRole("button", { name: /에서 theme-factory 빼기$/ })).toBeNull();
  expect(screen.getByRole("alert").textContent).toBe("받은 파일이 목록과 달라요");
  expect(screen.queryByRole("dialog", { name: "스킬 받기" })).toBeNull();
});

it("통신이 안 되면 설치 필요로 초안에 넣고 알린다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  fake.api.installSkill = () => Promise.reject(new Error("지금은 받을 수 없어요"));
  pickSkill("theme-factory");
  fireEvent.click(screen.getByRole("button", { name: "설치하고 적용" }));
  await settle();
  expect(status()).toBe("지금은 받을 수 없어요");
  expect(within(sheet()).getByRole("button", { name: "theme-factory 설치" })).toBeTruthy();
});

it("받는 동안 다른 프리셋을 고치기 시작하면 받은 스킬을 그 초안에 넣지 않고 알린다", async () => {
  const fake = await finished();
  let finish!: () => void;
  fake.api.installSkill = () => new Promise<void>((r) => (finish = r));
  fireEvent.click(within(screen.getByRole("group", { name: "과정" })).getByRole("button", { name: /기획/ }));
  pickSkill("theme-factory");
  fireEvent.click(screen.getByRole("button", { name: "설치하고 적용" }));
  await settle();
  fireEvent.click(within(lib()).getByRole("button", { name: /^발표 자료 프리셋/ }));
  press("고치기");
  finish();
  await settle();
  const told = screen.queryByRole("status")?.textContent;
  const save = vi.spyOn(fake.api, "saveUsage");
  await review();
  press("확정");
  await settle();
  const before = FIXTURES.good!.usages.find((u) => u.id === "u4")!;
  expect(save.mock.calls[0]![0].stages.map((x) => x.skills)).toEqual(before.stages.map((x) => x.skills));
  expect(told).toBe("받았지만 초안이 바뀌어 넣지 않았어요");
});

it("저장한 프리셋에서 받는 동안 고치기를 누르면 받은 스킬로 판을 올리지 않고 알린다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  let finish!: () => void;
  fake.api.installSkill = () => new Promise<void>((r) => (finish = r));
  const save = vi.spyOn(fake.api, "saveUsage");
  pickSkill("theme-factory");
  fireEvent.click(screen.getByRole("button", { name: "설치하고 적용" }));
  await settle();
  press("고치기");
  finish();
  await settle();
  expect(status()).toBe("받았지만 초안이 바뀌어 넣지 않았어요");
  expect(save).not.toHaveBeenCalled();
});

it("저장을 기다리는 동안 초안의 칸과 단추가 잠겨 고친 것이 버려지지 않고, 실패하면 풀린다", async () => {
  const fake = await finished();
  let fail!: () => void;
  fake.api.saveUsage = () =>
    new Promise((_, rej) => (fail = () => rej(new Error("같은 이름의 프리셋이 있어요. 이름을 바꿔 주세요"))));
  fireEvent.click(within(screen.getByRole("group", { name: "과정" })).getByRole("button", { name: /기획/ }));
  press("스킬 넣기");
  press("확정");
  await settle();
  const sh = within(sheet());
  const off = (el: HTMLElement) => (el as HTMLInputElement | HTMLButtonElement).disabled;
  const controls = () => [
    nameBox(),
    sh.getByRole("textbox", { name: "일하는 태도 더하기" }),
    ...sh.getAllByRole("button", { name: / 빼기$/ }), // 일하는 태도 · 스킬
    sh.getByRole("textbox", { name: "기획 할 일 1" }),
    sh.getByRole("button", { name: "할 일 1 지우기" }),
    sh.getByRole("textbox", { name: "기획에 할 일 더하기" }),
    sh.getByRole("button", { name: "스킬 넣기" }),
    sh.getByRole("button", { name: "큐브 A" }),
  ];
  expect(controls().map(off).every(Boolean)).toBe(true);
  expect(sh.queryByRole("group", { name: "넣을 스킬" })).toBeNull(); // 열어 둔 스킬 목록도 닫힌다
  fail();
  await settle();
  expect(controls().map(off).some(Boolean)).toBe(false);
  expect(sh.getByRole("group", { name: "넣을 스킬" })).toBeTruthy();
});

it("저장한 프리셋에서 연달아 뺀 두 스킬은 한 번 확정하면 함께 빠진다", async () => {
  const s = structuredClone(FIXTURES.good!);
  s.usages.find((u) => u.id === "u4")!.stages[0]!.skills = ["anthropics-skills-frontend-design", "pc-my-notes"];
  const fake = await renderPresets(s, "/presets?open=u4");
  const save = vi.spyOn(fake.api, "saveUsage");
  press("기획에서 frontend-design 빼기");
  press("기획에서 my-notes 빼기");
  expect(within(sheet()).getByText("스킬 없음")).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
  await review();
  press("확정");
  await settle();
  const saved = (await fake.api.getSnapshot()).usages.find((u) => u.id === "u4")!;
  expect(saved.version).toBe(2);
  expect(saved.stages[0]!.skills).toEqual([]);
  expect(save).toHaveBeenCalledTimes(1);
});

it("초안의 할 일을 고치고 더하고 지운다", async () => {
  await finished();
  const area = () => within(sheet());
  fireEvent.click(within(screen.getByRole("group", { name: "과정" })).getByRole("button", { name: /기획/ }));
  const first = () => screen.getByRole("textbox", { name: "기획 할 일 1" }) as HTMLInputElement;
  first().focus();
  fireEvent.change(first(), { target: { value: "  질문을 바꿨어요  " } });
  fireEvent.keyDown(first(), { key: "Enter" }); // 칸을 벗어나며 반영한다(앞뒤 빈칸은 뺀다)
  expect(first().value).toBe("질문을 바꿨어요");
  const add = screen.getByRole("textbox", { name: "기획에 할 일 더하기" }) as HTMLInputElement;
  fireEvent.change(add, { target: { value: "새 할 일" } });
  fireEvent.keyDown(add, { key: "Enter", isComposing: true });
  expect(screen.queryByRole("textbox", { name: "기획 할 일 4" })).toBeNull(); // 조합 중
  fireEvent.keyDown(add, { key: "Enter" });
  expect((screen.getByRole("textbox", { name: "기획 할 일 4" }) as HTMLInputElement).value).toBe("새 할 일");
  expect(add.value).toBe("");
  fireEvent.click(area().getByRole("button", { name: "할 일 1 지우기" }));
  expect((first() as HTMLInputElement).value).not.toBe("질문을 바꿨어요");
  expect(screen.queryByRole("textbox", { name: "기획 할 일 4" })).toBeNull();
  // 비우고 벗어나면 이전 글로 돌아간다
  const before = first().value;
  fireEvent.change(first(), { target: { value: "  " } });
  fireEvent.blur(first());
  expect(first().value).toBe(before);
});

it("일하는 태도를 더하고 뺀다", async () => {
  await finished();
  const add = screen.getByRole("textbox", { name: "일하는 태도 더하기" });
  fireEvent.change(add, { target: { value: "꼼꼼하게" } });
  fireEvent.keyDown(add, { key: "Enter" });
  expect(within(sheet()).getByText("꼼꼼하게")).toBeTruthy();
  press("꼼꼼하게 빼기");
  expect(within(sheet()).queryByText("꼼꼼하게")).toBeNull();
});

it("말로 고치면 초안에 들어간다", async () => {
  await finished();
  fireEvent.click(within(screen.getByRole("group", { name: "과정" })).getByRole("button", { name: /기획/ }));
  type("바꿀 것", "검토에서 성능도 봐 줘");
  press("보내기");
  await settle();
  expect(screen.getByText("검토에서 성능도 봐 줘", { selector: ".u" })).toBeTruthy();
  expect(screen.getByText("검토 과정에 한 줄로 넣었어요. 오른쪽에서 문장을 다듬거나 지울 수 있어요.")).toBeTruthy();
  const pipe = screen.getByRole("group", { name: "과정" });
  expect(within(pipe).getByRole("button", { name: /검토/ }).getAttribute("aria-pressed")).toBe("true");
  expect((screen.getByRole("textbox", { name: "검토 할 일 4" }) as HTMLInputElement).value).toBe(
    "검토에서 성능도 봐 줘",
  );
});

it("대상을 알 수 없는 요청은 어느 단계인지 묻고 초안을 보존한다", async () => {
  await finished();
  type("바꿀 것", "꼼꼼하게");
  press("보내기");
  await settle();
  expect(screen.getByText("어느 단계를 바꿀까요? 단계 이름을 알려 주세요.")).toBeTruthy();
  expect(within(sheet()).queryByText("꼼꼼하게")).toBeNull();
});

it("저장한 프리셋에서 말로 고치면 초안으로 불러와 고친다", async () => {
  await renderPresets("good", "/presets?open=u4");
  type("바꿀 것", "기획에 청중 수준도 적어 줘");
  press("보내기");
  await settle();
  expect(within(lib()).getByRole("heading", { name: "고치는 중" })).toBeTruthy();
  expect(screen.getByText(/‘발표 자료’ 1판을 불러왔어요/)).toBeTruthy();
  expect((screen.getByRole("textbox", { name: "기획 할 일 3" }) as HTMLInputElement).value).toBe(
    "기획에 청중 수준도 적어 줘",
  );
});

it("한글을 조합하는 중의 Enter는 보내지 않는다", async () => {
  await renderPresets();
  press("새 프리셋");
  const box = screen.getByRole("textbox", { name: "용도" });
  const sent = () => document.querySelectorAll(".u").length;
  fireEvent.change(box, { target: { value: PURPOSE } });
  fireEvent.keyDown(box, { key: "Enter", isComposing: true });
  expect(sent()).toBe(0);
  fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
  expect(sent()).toBe(0);
  fireEvent.keyDown(box, { key: "Enter" });
  expect(sent()).toBe(1);
  expect((screen.getByRole("textbox", { name: "바꿀 것" }) as HTMLTextAreaElement).value).toBe("");
});

it("입력하는 중에 스냅샷이 와도 글자와 초점과 캐럿이 남는다", async () => {
  const fake = await finished();
  const input = nameBox();
  input.focus();
  fireEvent.change(input, { target: { value: "새 이름" } });
  input.setSelectionRange(1, 2);
  const next = structuredClone(FIXTURES.good!);
  next.cubes = [...next.cubes].reverse(); // 큐브 자리가 바뀐 스냅샷
  next.cubes[0]!.battPct = 12;
  act(() => fake.push(next));
  expect(nameBox()).toBe(input); // 같은 칸이다(다시 만들지 않았다)
  expect(input.value).toBe("새 이름");
  expect(document.activeElement).toBe(input);
  expect([input.selectionStart, input.selectionEnd]).toEqual([1, 2]);
});

it("쓰던 글 상자와 할 일 칸의 글도 스냅샷에 지워지지 않는다", async () => {
  const fake = await finished();
  const box = screen.getByRole("textbox", { name: "바꿀 것" }) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: "보내지 않은 글" } });
  fireEvent.click(within(screen.getByRole("group", { name: "과정" })).getByRole("button", { name: /기획/ }));
  const task = screen.getByRole("textbox", { name: "기획 할 일 1" }) as HTMLInputElement;
  fireEvent.change(task, { target: { value: "적는 중" } });
  const next = structuredClone(FIXTURES.good!);
  next.cubes[0]!.battPct = 10;
  act(() => fake.push(next));
  expect(box.value).toBe("보내지 않은 글");
  expect((screen.getByRole("textbox", { name: "기획 할 일 1" }) as HTMLInputElement).value).toBe("적는 중");
});

it("스냅샷이 와도 대화 스크롤, 열린 스킬 목록, 열린 확인이 그대로다", async () => {
  const fake = await finished();
  const msgs = document.querySelector(".msgs") as HTMLElement;
  Object.defineProperty(msgs, "scrollTop", { value: 37, writable: true });
  pickSkill("theme-factory");
  expect(screen.getByRole("dialog", { name: "스킬 받기" })).toBeTruthy();
  const next = structuredClone(FIXTURES.good!);
  next.cubes[0]!.battPct = 33;
  act(() => fake.push(next));
  expect(msgs.scrollTop).toBe(37);
  expect(screen.getByRole("dialog", { name: "스킬 받기" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "선택으로 돌아가기" }));
  act(() => fake.push({ ...next, skills: next.skills.map((k) => ({ ...k })) }));
  expect(screen.getByRole("group", { name: "넣을 스킬" })).toBeTruthy(); // 목록도 열려 있다
});

it("다른 화면에 다녀와도 초안과 대화가 남는다", async () => {
  await finished();
  fireEvent.change(nameBox(), { target: { value: "내가 고친 이름" } });
  press("홈");
  expect(screen.queryByRole("textbox", { name: "프리셋 이름" })).toBeNull();
  press("설정");
  fireEvent.click(within(screen.getByRole("navigation", { name: "화면" })).getByRole("button", { name: "AI 프리셋" }));
  expect(nameBox().value).toBe("내가 고친 이름");
  expect(screen.getByText(`‘${PURPOSE}’에 맞는 프리셋을 만들었어요.`)).toBeTruthy();
  expect(screen.getByText(PURPOSE, { selector: ".u" })).toBeTruthy();
  expect(
    within(lib())
      .getByRole("button", { name: /^내가 고친 이름 초안/ })
      .getAttribute("aria-current"),
  ).toBe("true");
});

it("초안 줄을 누르면 초안이 열리고, 저장한 프리셋을 누르면 초안은 목록에 남는다", async () => {
  await finished();
  fireEvent.click(within(lib()).getByRole("button", { name: /^웹 앱 개발 프리셋/ }));
  expect(screen.queryByRole("textbox", { name: "프리셋 이름" })).toBeNull();
  expect(within(lib()).getByRole("heading", { name: "만드는 중" })).toBeTruthy();
  fireEvent.click(within(lib()).getByRole("button", { name: new RegExp(`^${PURPOSE} 초안`) }));
  expect(nameBox().value).toBe(PURPOSE);
});

it("고친 판 알림은 저장 응답이 스냅샷보다 먼저 와도 새 판 번호를 말한다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  // 저장은 다른 가짜에서 계산하고, 새 스냅샷은 응답이 끝난 다음에 보낸다(실제 앱은 둘이 따로 온다)
  const other = createFakeApi(structuredClone(FIXTURES.good!));
  let next!: Snapshot;
  other.api.onSnapshot((s) => (next = s));
  fake.api.reviewUsage = other.api.reviewUsage;
  fake.api.saveUsage = async (...args) => {
    const r = await other.api.saveUsage(...args);
    setTimeout(() => fake.push(next), 0);
    return r;
  };
  press("고치기");
  await review();
  press("확정");
  await settle();
  expect(status()).toBe("‘발표 자료’ 프리셋을 2판으로 저장했어요");
});

it("초안 줄에도 고른 큐브가 보인다", async () => {
  await finished();
  const row = () => within(lib()).getByRole("button", { name: new RegExp(`^${PURPOSE} 초안`) });
  expect(row().querySelectorAll(".ct")).toHaveLength(0);
  press("큐브 C");
  press("큐브 A");
  expect([...row().querySelectorAll(".ct")].map((e) => e.textContent)).toEqual(["C", "A"]);
  press("큐브 C");
  expect([...row().querySelectorAll(".ct")].map((e) => e.textContent)).toEqual(["A"]);
});

it("스킬 넣기 목록은 다른 과정을 고르면 닫힌다", async () => {
  await renderPresets("good", "/presets?open=u4");
  press("스킬 넣기");
  const pipe = () => screen.getByRole("group", { name: "과정" });
  fireEvent.click(within(pipe()).getByRole("button", { name: /자료 조사/ }));
  expect(screen.queryByRole("group", { name: "넣을 스킬" })).toBeNull();
  fireEvent.click(within(pipe()).getByRole("button", { name: /기획/ }));
  expect(screen.queryByRole("group", { name: "넣을 스킬" })).toBeNull(); // 돌아와도 닫혀 있다
});

it("스킬 넣기 목록은 말을 보내면 닫힌다", async () => {
  await finished();
  press("스킬 넣기");
  expect(screen.getByRole("group", { name: "넣을 스킬" })).toBeTruthy();
  type("바꿀 것", "검토에서 성능도 봐 줘"); // 같은 과정에 할 일이 붙는다
  press("보내기");
  expect(screen.queryByRole("group", { name: "넣을 스킬" })).toBeNull();
});

// ---- 작은 작업
const SMALL = "문서와 주석의 오타 고치기";
const sizeBtn = () => screen.getByRole("button", { name: /작업 크기/ }) as HTMLButtonElement;
const pickSize = (name: string) => {
  fireEvent.click(sizeBtn());
  fireEvent.click(screen.getByRole("menuitemradio", { name: new RegExp(`^${name}`) }));
};
async function smallFinished(scn: string | Snapshot = "good", text = SMALL) {
  const fake = await renderPresets(scn);
  press("새 프리셋");
  pickSize("작은 작업");
  type("용도", text);
  press("보내기");
  await settle();
  await lines(2);
  return fake;
}

it("[새 프리셋] 뒤 입력칸 아래에 작업 크기 단추가 있고 처음은 큰 작업이다", async () => {
  await renderPresets();
  press("새 프리셋");
  expect(sizeBtn().textContent).toBe("큰 작업");
  expect(sizeBtn().disabled).toBe(false);
  expect(screen.queryByRole("menu")).toBeNull();
});

it("크기 단추를 누르면 둘을 고르는 메뉴가 뜨고 고른 것에 표시가 있다", async () => {
  await renderPresets();
  press("새 프리셋");
  fireEvent.click(sizeBtn());
  const menu = screen.getByRole("menu", { name: "작업 크기" });
  const items = within(menu).getAllByRole("menuitemradio");
  expect(items.map((x) => x.textContent)).toEqual(["큰 작업여러 단계로 시작해요", "작은 작업한 단계로 시작해요"]);
  expect(items.map((x) => x.getAttribute("aria-checked"))).toEqual(["true", "false"]);
  fireEvent.click(items[1]!);
  expect(screen.queryByRole("menu")).toBeNull();
  expect(sizeBtn().textContent).toBe("작은 작업");
  fireEvent.click(sizeBtn());
  expect(screen.getAllByRole("menuitemradio").map((x) => x.getAttribute("aria-checked"))).toEqual(["false", "true"]);
});

it("메뉴는 Esc와 바깥 누름으로 닫힌다", async () => {
  await renderPresets();
  press("새 프리셋");
  fireEvent.click(sizeBtn());
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.click(sizeBtn());
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("menu")).toBeNull();
});

it("스냅샷이 와도 고른 크기와 열린 메뉴가 그대로다", async () => {
  const { push } = await renderPresets();
  press("새 프리셋");
  pickSize("작은 작업");
  fireEvent.click(sizeBtn());
  const next = structuredClone(FIXTURES.good!);
  next.cubes[0]!.battPct = 55;
  act(() => push(next));
  expect(screen.getByRole("menu", { name: "작업 크기" })).toBeTruthy();
  expect(screen.getByRole("menuitemradio", { name: /^작은 작업/ }).getAttribute("aria-checked")).toBe("true");
  expect(sizeBtn().textContent).toBe("작은 작업");
});

it("작은 작업으로 보내면 draftUsage가 (글, small)로 불리고 초안이 생기면 크기가 잠긴다", async () => {
  const fake = await renderPresets();
  const spy = vi.spyOn(fake.api, "draftUsage");
  press("새 프리셋");
  pickSize("작은 작업");
  type("용도", SMALL);
  press("보내기");
  await settle();
  expect(spy).toHaveBeenCalledWith(SMALL, "small");
  expect(sizeBtn().disabled).toBe(true);
  expect(sizeBtn().textContent).toBe("작은 작업");
});

it("큰 작업으로 보내면 (글, big)이고 잠긴 단추는 큰 작업이다", async () => {
  const fake = await renderPresets();
  const spy = vi.spyOn(fake.api, "draftUsage");
  press("새 프리셋");
  type("용도", PURPOSE);
  press("보내기");
  await settle();
  expect(spy).toHaveBeenCalledWith(PURPOSE, "big");
  expect(sizeBtn().disabled).toBe(true);
  expect(sizeBtn().textContent).toBe("큰 작업");
});

it("작은 작업 초안은 두 걸음(용도 읽기, 바로 하기) 뒤에 고칠 수 있다", async () => {
  await renderPresets();
  press("새 프리셋");
  pickSize("작은 작업");
  type("용도", SMALL);
  press("보내기");
  await settle();
  expect(steps().map((li) => li.querySelector("b")!.textContent)).toEqual(["용도 읽기", "바로 하기"]);
  expect(done()).toBe(0);
  await tick(750);
  expect(done()).toBe(1);
  expect((screen.getByRole("button", { name: "확정" }) as HTMLButtonElement).disabled).toBe(true);
  await tick(750);
  expect(done()).toBe(2);
  expect((screen.getByRole("button", { name: "확정" }) as HTMLButtonElement).disabled).toBe(false);
  expect((screen.getByRole("button", { name: "보내기" }) as HTMLButtonElement).disabled).toBe(false);
  expect(within(sheet()).getByRole("heading", { name: "큐브에 담기" })).toBeTruthy();
  // 고른 과정은 0번에 머문다
  expect(within(within(sheet()).getByRole("group", { name: "과정" })).getAllByRole("button")).toHaveLength(1);
  expect(within(sheet()).getByRole<HTMLInputElement>("textbox", { name: "단계 이름" }).value).toBe("바로 하기");
});

it("작은 작업 초안의 말풍선에 실제 단계 수가 보인다", async () => {
  await smallFinished();
  expect(screen.getByText(/1단계로 구성했어요/)).toBeTruthy();
  expect(screen.getByText(/할 일 3개/)).toBeTruthy();
  expect(screen.getByText("오른쪽에서 단계를 편집하거나 아래에 바꿀 내용을 적어 주세요.")).toBeTruthy();
});

it("작은 작업에서 짧은 할 일을 문장으로 고치고 새 할 일과 함께 저장한다", async () => {
  await smallFinished();
  const sh = within(sheet());
  const first = sh.getByRole("textbox", { name: "바로 하기 할 일 1" }) as HTMLInputElement;
  expect(first.value).toBe("오타 찾기");
  const sentence = "인용문은 그대로 두고 본문에 있는 오타만 고쳐 줘";
  fireEvent.change(first, { target: { value: sentence } });
  fireEvent.blur(first);
  const add = sh.getByRole("textbox", { name: "바로 하기에 할 일 더하기" }) as HTMLInputElement;
  expect(add.maxLength).toBe(60);
  fireEvent.keyDown(add, { key: "Enter", target: { value: "맞춤법" } });
  press("할 일 2 지우기");
  await review();
  press("확정");
  await settle();
  expect(within(sheet()).getByText(sentence)).toBeTruthy();
  expect(within(sheet()).getByText("맞춤법")).toBeTruthy();
  expect(within(sheet()).queryByText("문장 다듬기")).toBeNull();
});

it("작은 작업 초안에 보낸 문장을 바로 하기 과정에 그대로 더한다", async () => {
  await smallFinished();
  const sentence = "인용문은 그대로 두고 본문에 있는 오타만 고쳐 줘";
  type("바꿀 것", sentence);
  press("보내기");
  await settle();
  expect(within(sheet()).getByDisplayValue(sentence)).toBeTruthy();
  expect(sizeBtn().textContent).toBe("작은 작업");
});

it("작은 작업을 담을 때는 범위 고르기가 없고 전체 과정으로 담긴다", async () => {
  const fake = await smallFinished();
  expect(within(sheet()).queryByRole("group", { name: "담을 범위" })).toBeNull();
  const add = vi.spyOn(fake.api, "addCubeSetting");
  press("큐브 C");
  press("확정");
  await settle();
  expect(add).toHaveBeenCalledWith(2, { usage: "u6", stage: "all" });
  expect(status()).toBe("‘오타 고치기’ 프리셋을 저장하고 큐브 C에 담았어요");
});

it("큰 작업 초안에는 담을 범위가 있다", async () => {
  await finished();
  expect(within(sheet()).getByRole("group", { name: "담을 범위" })).toBeTruthy();
});

it("견본 용도는 고른 크기의 것만 보인다", async () => {
  await renderPresets();
  press("새 프리셋");
  const chips = () =>
    within(screen.getByRole("group", { name: "견본 용도" }))
      .getAllByRole("button")
      .map((b) => b.textContent);
  expect(chips()).toHaveLength(3);
  expect(chips()).not.toContain(SMALL);
  pickSize("작은 작업");
  expect(chips()).toEqual([SMALL]);
  pickSize("큰 작업");
  expect(chips()).toHaveLength(3);
});

it("저장한 작은 작업 프리셋을 열면 크기가 작은 작업으로 잠겨 있고 담을 범위가 없다", async () => {
  await smallFinished();
  press("확정");
  await settle();
  expect(sizeBtn().disabled).toBe(true);
  expect(sizeBtn().textContent).toBe("작은 작업");
  expect(within(sheet()).queryByRole("group", { name: "담을 범위" })).toBeNull();
  expect(within(sheet()).getByText("간단 · 1판")).toBeTruthy();
  expect(within(lib()).getByRole("button", { name: /^오타 고치기 프리셋, 간단 1판/ })).toBeTruthy();
});

it("견본 초안이면 서버 없이 만든 초안이라는 말과 까닭이 보인다", async () => {
  await finished();
  expect(screen.getByText("서버 없이 만든 초안이에요. 서버에 연결할 수 없어요")).toBeTruthy();
  // 견본 안내는 위 한 줄뿐이다: 옛 "견본으로 채웠어요" 문구가 겹쳐 나오지 않는다
  expect(screen.queryByText(/견본으로 채웠어요/)).toBeNull();
});

it("서버 초안이면 그 말이 없다", async () => {
  const fake = await renderPresets();
  const real = fake.api.draftUsage;
  fake.api.draftUsage = vi.fn(async (p, size) => {
    const { why, ...d } = await real(p, size);
    void why;
    return { ...d, from: "server" as const };
  });
  press("새 프리셋");
  type("용도", PURPOSE);
  press("보내기");
  await settle();
  await lines(5);
  expect(screen.queryByText(/서버 없이 만든 초안이에요/)).toBeNull();
  // 서버가 만든 초안에 "견본으로 채웠다"는 옛 안내가 붙으면 틀린 말이 된다
  expect(screen.queryByText(/견본으로 채웠어요/)).toBeNull();
});

it("저장한 프리셋을 고쳐 다시 저장해도 plan이 넘어간다", async () => {
  const plan = { id: "p1", promptVersion: "v1", hash: "h1" };
  const snap = structuredClone(FIXTURES.good!);
  snap.usages.find((u) => u.id === "u4")!.plan = plan;
  const fake = await renderPresets(snap, "/presets?open=u4");
  const save = vi.spyOn(fake.api, "saveUsage");
  press("고치기");
  press("검토하기");
  await settle();
  press("확정");
  await settle();
  expect(save.mock.calls[0]![0].plan).toEqual(plan);
  expect(save.mock.calls[0]![0]).not.toHaveProperty("from");
});

it("단계의 스킬 선택 창에서 많은 후보를 설명과 상태로 좁히고 선택한다", async () => {
  const s = structuredClone(FIXTURES.good!);
  const original = s.skills[0]!;
  s.skills.push(
    ...Array.from({ length: 100 }, (_, i) => ({
      ...original,
      id: `report-${i}`,
      name: `리포트 ${i}`,
      purpose: i === 99 ? "CSV 표 만들기" : "문서 요약",
    })),
  );
  await renderPresets(s, "/presets?open=u4");
  press("스킬 넣기");
  const dialog = within(screen.getByRole("dialog", { name: "스킬 아카이브" }));
  const search = dialog.getByRole("searchbox", { name: "스킬 검색" });
  expect(document.activeElement).toBe(search);
  fireEvent.change(search, { target: { value: " csv " } });
  expect(dialog.getByText("리포트 99")).toBeTruthy();
  expect(dialog.queryByText("리포트 98")).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "설치 필요" }));
  expect(dialog.getByText("조건에 맞는 스킬이 없어요.")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "설치됨" }));
  fireEvent.click(dialog.getByRole("checkbox", { name: "리포트 99 선택" }));
  press("적용");
  await settle();
  expect(screen.queryByRole("dialog", { name: "스킬 아카이브" })).toBeNull();
  expect(within(sheet()).getByText("리포트 99")).toBeTruthy();
});

it("목록 스킬 200개짜리 아카이브를 열고 용도·쓸 때로 찾는다", async () => {
  const s = structuredClone(FIXTURES.good!);
  const original = s.skills[0]!;
  const categories = ["문서 작성", "데이터 분석", "화면 디자인", "코드 검토"];
  s.skills.push(
    ...Array.from({ length: 200 }, (_, i) => ({
      ...original,
      id: `list-${i}`,
      name: `list-skill-${i}`,
      category: categories[i % categories.length],
      purpose: i === 150 ? "회의록을 한 장으로 정리" : "문서를 읽기 쉽게 다듬기",
      when: i === 151 ? "분기 정산서를 검토할 때" : "초안을 받아 손볼 때",
    })),
  );
  await renderPresets(s);
  press("스킬 아카이브");
  const archive = within(screen.getByRole("dialog", { name: "스킬 아카이브" }));
  expect(archive.getByRole("checkbox", { name: "list-skill-0 선택" })).toBeTruthy();
  const search = archive.getByRole("searchbox", { name: "스킬 검색" });
  fireEvent.change(search, { target: { value: "회의록" } });
  expect(archive.getByRole("checkbox", { name: "list-skill-150 선택" })).toBeTruthy();
  expect(archive.queryByRole("checkbox", { name: "list-skill-0 선택" })).toBeNull();
  fireEvent.change(search, { target: { value: "정산서" } });
  expect(archive.getByRole("checkbox", { name: "list-skill-151 선택" })).toBeTruthy();
  expect(archive.queryByRole("checkbox", { name: "list-skill-150 선택" })).toBeNull();
  fireEvent.change(search, { target: { value: "없는말없는말" } });
  expect(archive.getByText("조건에 맞는 스킬이 없어요.")).toBeTruthy();
});

it("AI의 스킬 아카이브에서 용도·출처·권한으로 찾아 선택한 프리셋 단계에 넣는다", async () => {
  const fake = await renderPresets();
  press("스킬 아카이브");
  const archive = within(screen.getByRole("dialog", { name: "스킬 아카이브" }));
  const select = (label: string, value: string) =>
    fireEvent.change(archive.getByRole("combobox", { name: label }), { target: { value } });
  const category = within(archive.getByRole("group", { name: "용도 분류" })).getByRole("button", {
    name: /화면 디자인/,
  });
  fireEvent.click(category);
  expect(category.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(archive.getByRole("radio", { name: "공식" }));
  fireEvent.click(archive.getByRole("radio", { name: "읽기 전용" }));
  expect(archive.getByText("조건에 맞는 스킬이 없어요.")).toBeTruthy();
  fireEvent.click(archive.getByRole("radio", { name: "읽기·쓰기" }));
  select("담을 프리셋", "u4");
  select("담을 과정", "plan");
  fireEvent.click(archive.getByRole("checkbox", { name: "frontend-design 선택" }));
  press("적용");
  await settle();
  expect(screen.getByRole("button", { name: "기획에서 frontend-design 빼기" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "검토하기" })).toBeTruthy();
  expect((await fake.api.getSnapshot()).usages.find((u) => u.id === "u4")?.version).toBe(1);
});

it("두 진입 경로에 보던 프리셋과 단계가 미리 선택되고 대상을 바꾸면 새 단계에 담는다", async () => {
  await renderPresets("good", "/presets?open=u4");
  const stage = FIXTURES.good!.usages.find((u) => u.id === "u4")!.stages[1]!;
  fireEvent.click(within(screen.getByRole("group", { name: "과정" })).getByText(stage.title));
  const combo = (name: string) => screen.getByRole("combobox", { name }) as HTMLSelectElement;
  for (const entry of ["스킬 아카이브", "스킬 넣기"]) {
    press(entry);
    expect(combo("담을 프리셋").value).toBe("u4");
    expect(combo("담을 과정").value).toBe(stage.key);
    if (entry === "스킬 아카이브")
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "닫기" }));
  }
  fireEvent.change(combo("담을 프리셋"), { target: { value: "u2" } });
  expect(combo("담을 과정").value).toBe("");
  fireEvent.change(combo("담을 과정"), { target: { value: "plan" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "my-notes 선택" }));
  press("적용");
  await settle();
  expect(nameBox().value).toBe("강의 슬라이드");
  expect(within(sheet()).getByRole("button", { name: "기획에서 my-notes 빼기" })).toBeTruthy();
  press("스킬 아카이브");
  expect(combo("담을 프리셋").selectedOptions[0]?.textContent).toBe("강의 슬라이드");
  expect(combo("담을 과정").value).toBe("plan");
});

it("공식 자료와 용도로 함께 검색하고 추가 전에 스타 출처를 확인한다", async () => {
  await renderPresets();
  press("스킬 아카이브");
  const archive = within(screen.getByRole("dialog", { name: "스킬 아카이브" }));
  const search = archive.getByRole("searchbox", { name: "스킬 검색" });
  fireEvent.change(search, { target: { value: "공식 슬라이드" } });
  expect(archive.getByRole("button", { name: "theme-factory 상세 보기" })).toBeTruthy();
  expect(archive.queryByText("my-notes")).toBeNull();
  expect(archive.getByRole("img", { name: "Anthropic 공식 저장소" })).toBeTruthy();
  press("theme-factory 상세 보기");
  const details = within(screen.getByRole("dialog", { name: "theme-factory 상세 정보" }));
  expect(details.getByText(/205,413/)).toBeTruthy();
  expect(details.getByRole("link", { name: "스킬 원문 보기" }).getAttribute("href")).toContain("/blob/");
  press("상세 닫기");
  fireEvent.change(search, { target: { value: "" } });
  fireEvent.click(archive.getByRole("radio", { name: "공식" }));
  expect(archive.queryByText("my-notes")).toBeNull();
  expect(archive.getAllByRole("img", { name: "Anthropic 공식 저장소" })).toHaveLength(3);
});

it("공식 회사와 GitHub 최소 스타 조건을 독립적으로 적용하고 선택을 유지한다", async () => {
  const snapshot = structuredClone(FIXTURES.good!);
  const base = snapshot.skills[0]!;
  snapshot.skills.push(
    {
      ...base,
      id: "goal",
      name: "define-goal",
      url: `https://github.com/openai/skills/tree/${"a".repeat(40)}/skills/.curated/define-goal`,
    },
    { ...base, id: "community", name: "team-skill", url: "https://github.com/example/team-skills" },
    { ...base, id: "unknown", name: "old-skill", url: null },
  );
  await renderPresets(snapshot);
  press("스킬 아카이브");
  const archive = within(screen.getByRole("dialog", { name: "스킬 아카이브" }));
  const selectSource = (name: string) => fireEvent.click(archive.getByRole("radio", { name }));
  const check = (name: string) => archive.queryByRole("checkbox", { name: name + " 선택" });
  selectSource("공식");
  fireEvent.click(archive.getByRole("button", { name: "OpenAI" }));
  expect(check("define-goal")).toBeTruthy();
  expect(check("theme-factory")).toBeNull();
  fireEvent.click(check("define-goal")!);
  selectSource("GitHub");
  expect(check("team-skill")).toBeTruthy();
  expect(check("old-skill")).toBeNull();
  expect(check("my-notes")).toBeNull();
  fireEvent.change(archive.getByRole("slider", { name: "최소 스타 수" }), { target: { value: "29366" } });
  expect(check("define-goal")).toBeTruthy();
  expect(check("team-skill")).toBeNull();
  fireEvent.change(archive.getByRole("slider", { name: "최소 스타 수" }), { target: { value: "29367" } });
  expect(check("define-goal")).toBeNull();
  expect(check("theme-factory")).toBeTruthy();
  const stars = archive.getByRole("spinbutton", { name: "최소 스타 직접 입력" }) as HTMLInputElement;
  expect(stars.value).toBe("29367");
  fireEvent.change(stars, { target: { value: "10000" } });
  const gauge = archive.getByRole("slider", { name: "최소 스타 수" }) as HTMLInputElement;
  expect(gauge.value).toBe("10000");

  selectSource("내 PC");
  expect(check("my-notes")).toBeTruthy();
  expect(archive.queryByRole("slider")).toBeNull();
  fireEvent.click(archive.getByRole("button", { name: "검색 조건 초기화" }));
  expect((check("define-goal") as HTMLInputElement).checked).toBe(true);
  expect(check("old-skill")).toBeTruthy();
});

it("상세에서 담은 세부 작업과 내 지침은 적용한 과정의 초안에 들어간다", async () => {
  const snapshot = structuredClone(FIXTURES.good!);
  snapshot.skills.push({
    ...snapshot.skills[0]!,
    id: "canvas",
    name: "json-canvas",
    options: ["새 캔버스 만들기", "두 노드 연결하기"],
  });
  await renderPresets(snapshot, "/presets?open=u4");
  press("스킬 넣기");
  press("json-canvas 상세 보기");
  press("두 노드 연결하기");
  fireEvent.change(screen.getByRole("textbox", { name: "내 지침" }), {
    target: { value: "흐름을 왼쪽에서 오른쪽으로 정리한다." },
  });
  press("선택에 담기");
  expect((screen.getByRole("checkbox", { name: "json-canvas 선택" }) as HTMLInputElement).checked).toBe(true);
  press("적용");
  await settle();
  expect(within(sheet()).getByDisplayValue("json-canvas · 두 노드 연결하기")).toBeTruthy();
  expect(within(sheet()).getByDisplayValue("흐름을 왼쪽에서 오른쪽으로 정리한다.")).toBeTruthy();
});

it("프리셋을 선택하지 않아도 검색 결과를 일괄 설치하고 실패한 항목만 다시 받는다", async () => {
  const fake = await renderPresets();
  const real = fake.api.installSkill;
  const install = vi
    .spyOn(fake.api, "installSkill")
    .mockImplementation((id) =>
      id.endsWith("brand-guidelines") ? Promise.reject(new Error("다운로드 실패")) : real(id),
    );
  const before = (await fake.api.getSnapshot()).usages;
  press("스킬 아카이브");
  press("일괄 설치");
  press("검색 결과 전체 선택");
  press("선택한 2개 설치");
  const confirm = screen.getByRole("region", { name: "일괄 설치 확인" });
  expect(within(confirm).getByText("theme-factory")).toBeTruthy();
  expect(within(confirm).getAllByText("Apache-2.0")).toHaveLength(2);
  expect(install).not.toHaveBeenCalled();
  press("2개 설치 시작");
  await settle();
  expect(install).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("brand-guidelines 설치 오류").textContent).toBe("다운로드 실패");
  install.mockImplementation(real);
  press("실패한 1개 다시 시도");
  press("1개 설치 시작");
  await settle();
  expect(install).toHaveBeenCalledTimes(3);
  expect(install.mock.calls[2]![0]).toBe("anthropics-skills-brand-guidelines");
  expect((await fake.api.getSnapshot()).usages).toEqual(before);
});

it("검색을 바꿔도 일괄 선택을 유지하고 확인을 취소하면 설치하지 않는다", async () => {
  const fake = await renderPresets();
  const install = vi.spyOn(fake.api, "installSkill");
  press("스킬 아카이브");
  press("일괄 설치");
  fireEvent.click(screen.getByRole("checkbox", { name: "theme-factory 선택" }));
  fireEvent.change(screen.getByRole("searchbox", { name: "스킬 검색" }), { target: { value: "brand-guidelines" } });
  press("검색 결과 전체 선택");
  press("선택한 2개 설치");
  press("선택으로 돌아가기");
  expect(screen.getByRole("button", { name: "선택한 2개 설치" })).toBeTruthy();
  expect(install).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: /브랜드·테마 1/ })).toBeTruthy();
  press("검색 조건 초기화");
  expect((screen.getByRole("searchbox", { name: "스킬 검색" }) as HTMLInputElement).value).toBe("");
  expect(screen.getByRole("button", { name: /모든 용도 4/ }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "선택한 2개 설치" })).toBeTruthy();
});

it("설치 확인이 꺼져 있으면 즉시 순서대로 받고 진행 중에는 중복 실행을 막는다", async () => {
  const snapshot = structuredClone(FIXTURES.good!);
  snapshot.settings.prefs.askInstall = false;
  const fake = await renderPresets(snapshot);
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const install = vi.spyOn(fake.api, "installSkill").mockImplementationOnce(() => waiting);
  press("스킬 아카이브");
  press("일괄 설치");
  expect((screen.getByRole("checkbox", { name: "my-notes 선택" }) as HTMLInputElement).disabled).toBe(true);
  press("검색 결과 전체 선택");
  press("선택한 2개 설치");
  expect(screen.getByRole("progressbar", { name: "설치 진행률" })).toBeTruthy();
  const dialog = screen.getByRole("dialog", { name: "스킬 아카이브" });
  expect((within(dialog).getByRole("button", { name: "닫기" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  expect(install).toHaveBeenCalledTimes(1);
  finish();
  await settle();
  expect(install).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("region", { name: "설치 결과" }).textContent).toContain("설치됨 2개");
});

it("프리셋을 고르기 전에도 상세 설명을 보고 닫으면 검색과 일괄 선택이 유지된다", async () => {
  const fake = await renderPresets();
  const install = vi.spyOn(fake.api, "installSkill");
  press("스킬 아카이브");
  expect((screen.getByRole("button", { name: "적용" }) as HTMLButtonElement).disabled).toBe(true);
  const search = screen.getByRole("searchbox", { name: "스킬 검색" });
  fireEvent.change(search, { target: { value: "theme" } });
  press("theme-factory 상세 보기");
  const info = within(screen.getByRole("dialog", { name: "theme-factory 상세 정보" }));
  const disclosure = info.getByText("상세 설명과 출처");
  expect(disclosure.closest("details")!.open).toBe(true);
  expect(info.queryByText("theme-factory 견본 설명")).toBeNull();
  expect(info.getByText("Apache-2.0")).toBeTruthy();
  expect(info.getByRole("link", { name: "스킬 원문 보기" }).getAttribute("href")).toContain("/SKILL.md");
  fireEvent.click(info.getByRole("button", { name: "상세 닫기" }));
  expect((search as HTMLInputElement).value).toBe("theme");
  press("일괄 설치");
  const check = screen.getByRole("checkbox", { name: "theme-factory 선택" }) as HTMLInputElement;
  fireEvent.click(check);
  press("theme-factory 상세 보기");
  fireEvent(screen.getByRole("dialog", { name: "theme-factory 상세 정보" }), new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog", { name: "theme-factory 상세 정보" })).toBeNull();
  expect(check.checked).toBe(true);
  expect(screen.getByRole("button", { name: "선택한 1개 설치" })).toBeTruthy();
  expect(install).not.toHaveBeenCalled();
});

it("하트로 거르고 검색을 바꿔도 여러 스킬을 한 과정의 초안에 함께 담는다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  const install = vi.spyOn(fake.api, "installSkill");
  press("스킬 넣기");
  press("my-notes 즐겨찾기");
  press("즐겨찾기만 보기");
  expect(screen.queryByRole("button", { name: "theme-factory 상세 보기" })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "my-notes 선택" }));
  press("즐겨찾기만 보기");
  fireEvent.change(screen.getByRole("searchbox", { name: "스킬 검색" }), { target: { value: "theme" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "theme-factory 선택" }));
  press("적용");
  press("설치 없이 적용");
  await settle();
  expect(install).not.toHaveBeenCalled();
  expect(within(sheet()).getByRole("button", { name: "기획에서 my-notes 빼기" })).toBeTruthy();
  expect(within(sheet()).getByRole("button", { name: "기획에서 theme-factory 빼기" })).toBeTruthy();
  expect(within(sheet()).getByRole("button", { name: "theme-factory 설치" })).toBeTruthy();
  expect((await fake.api.getSnapshot()).usages.find((u) => u.id === "u4")!.stages[0]!.skills).toEqual([]);
  press("스킬 아카이브");
  expect(screen.getByRole("button", { name: "my-notes 즐겨찾기" }).getAttribute("aria-pressed")).toBe("true");
  expect((screen.getByRole("checkbox", { name: "my-notes 선택" }) as HTMLInputElement).disabled).toBe(true);
  press("my-notes 즐겨찾기");
  press("즐겨찾기만 보기");
  expect(screen.getByText("좋아요를 누른 스킬이 여기에 표시돼요.")).toBeTruthy();
});

it("여러 개 담기를 취소하면 초안이 생기지 않고, 다시 담아 확정하면 그 과정에만 저장된다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  const original = (await fake.api.getSnapshot()).usages.find((u) => u.id === "u4")!;
  press(/3 작성/);
  press("스킬 아카이브");
  press("검색 결과 전체 선택");
  press("취소");
  expect(screen.getAllByRole("checkbox").every((e) => !(e as HTMLInputElement).checked)).toBe(true);
  expect((screen.getByRole("button", { name: "적용" }) as HTMLButtonElement).disabled).toBe(true);
  press("검색 결과 전체 선택");
  press("적용");
  press("설치 없이 적용");
  await settle();
  await review();
  press("확정");
  await settle();
  const saved = (await fake.api.getSnapshot()).usages.find((u) => u.id === "u4")!;
  expect(saved.version).toBe(original.version + 1);
  expect(saved.stages[2]!.skills).toHaveLength(4);
  expect(new Set(saved.stages[2]!.skills)).toEqual(new Set(FIXTURES.good!.skills.map((k) => k.id)));
  expect(saved.stages.filter((s) => s.key !== saved.stages[2]!.key).map((s) => s.skills)).toEqual(
    original.stages.filter((s) => s.key !== saved.stages[2]!.key).map((s) => s.skills),
  );
});

it("선택만 하면 설치하지 않고 적용 때 미설치 목록을 보여 주며 사용 안 함은 선택에서 뺀다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  const install = vi.spyOn(fake.api, "installSkill");
  press("스킬 아카이브");
  const select = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name: name + " 선택" }));
  select("theme-factory");
  select("my-notes");
  press("my-notes 싫어요");
  await settle();
  expect((screen.getByRole("checkbox", { name: "my-notes 선택" }) as HTMLInputElement).disabled).toBe(true);
  expect(install).not.toHaveBeenCalled();
  press("적용");
  const ask = within(screen.getByRole("dialog", { name: "스킬 받기" }));
  expect(ask.getByText("theme-factory")).toBeTruthy();
  expect(ask.queryByText("my-notes")).toBeNull();
  expect(install).not.toHaveBeenCalled();
  press("설치 없이 적용");
  expect(within(sheet()).getByRole("button", { name: "theme-factory 설치" })).toBeTruthy();
  expect(within(sheet()).queryByRole("button", { name: "기획에서 my-notes 빼기" })).toBeNull();
  expect((await fake.api.getSnapshot()).settings.prefs.blockedSkills).toContain("pc-my-notes");
});

it("공개 스킬의 서버 합계를 표시하고 좋아요 취소와 사용 안 함을 반영한다", async () => {
  const fake = await renderPresets();
  const skill = (await fake.api.getSnapshot()).skills.find((k) => k.name === "theme-factory")!;
  const sync = vi.spyOn(fake.api, "syncSkillLikes").mockImplementation(async (ids) => ({
    [skill.id]: 8 + Number(ids.includes(skill.id)),
  }));
  press("스킬 아카이브");
  await settle();
  const like = screen.getByRole("button", { name: "theme-factory 즐겨찾기" });
  expect(like.textContent).toBe("8");
  fireEvent.click(like);
  await settle();
  expect(like.textContent).toBe("9");
  press("theme-factory 싫어요");
  await settle();
  expect(like.textContent).toBe("8");
  expect(like.getAttribute("aria-pressed")).toBe("false");
  const card = within(like.closest("article")!);
  const detail = card.getByRole("button", { name: "theme-factory 상세 보기" }) as HTMLButtonElement;
  expect(detail.disabled).toBe(true);
  expect((like as HTMLButtonElement).disabled).toBe(true);
  expect((card.getByRole("checkbox") as HTMLInputElement).disabled).toBe(true);
  press("theme-factory 싫어요");
  await settle();
  expect(detail.disabled).toBe(false);
  expect((like as HTMLButtonElement).disabled).toBe(false);
  press("my-notes 즐겨찾기");
  await settle();
  expect(sync.mock.calls.flat(2)).not.toContain("pc-my-notes");
  press("my-notes 즐겨찾기");
});

it("집계 연결이 복구되면 내 표를 동기화하고 늦은 이전 응답을 무시한다", async () => {
  const fake = await renderPresets();
  const id = (await fake.api.getSnapshot()).skills.find((k) => k.name === "theme-factory")!.id;
  let finish!: (counts: Record<string, number>) => void;
  const sync = vi
    .spyOn(fake.api, "syncSkillLikes")
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce(null)
    .mockResolvedValue({ [id]: 5 });
  press("스킬 아카이브");
  const like = screen.getByRole("button", { name: "theme-factory 즐겨찾기" });
  fireEvent.click(like);
  await settle();
  expect(like.textContent).toBe("—");
  expect(like.getAttribute("aria-pressed")).toBe("true");
  fireEvent(window, new Event("online"));
  await settle();
  expect(sync.mock.lastCall?.[0]).toContain(id);
  expect(like.textContent).toBe("5");
  finish({ [id]: 2 });
  await settle();
  expect(like.textContent).toBe("5");
  fireEvent.click(like);
  await settle();
});

it("서버가 꺼져도 견본을 만들고 검토 전 연결을 안내한다", async () => {
  await finished({ ...FIXTURES.good!, cloud: { on: false, share: false } });
  expect(screen.getByText("서버에 연결해야 프리셋을 고치고 확정할 수 있어요")).toBeTruthy();
  expect((screen.getByRole("button", { name: "검토하기" }) as HTMLButtonElement).disabled).toBe(true);
});

it("검토 결과가 나오면 아래의 검토 결과로 가는 단추가 생기고 누르면 그 자리로 간 뒤 사라진다", async () => {
  const go = vi.fn();
  const was = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = go;
  try {
    await finished();
    expect(screen.getByRole("region", { name: "검토 결과" })).toBeTruthy();
    press("검토 결과 보기");
    expect(go).toHaveBeenCalledTimes(1);
    expect(go.mock.contexts[0]).toBe(screen.getByRole("region", { name: "검토 결과" }));
    // 한 번 본 결과에는 단추가 다시 나오지 않는다
    expect(screen.queryByRole("button", { name: "검토 결과 보기" })).toBeNull();
  } finally {
    Element.prototype.scrollIntoView = was;
  }
});

it("검토 결과는 큐브에 담기보다 앞에 있다", async () => {
  await finished();
  const result = screen.getByRole("region", { name: "검토 결과" });
  const load = screen.getByRole("group", { name: "큐브에 담기" });
  expect(result.compareDocumentPosition(load) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("과정의 설치 필요 스킬을 한 번에 모두 받는다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  const u4 = snap.usages.find((u) => u.id === "u4")!;
  const need = snap.skills.filter((k) => k.source === "list" && !k.installed && !k.state).map((k) => k.id);
  expect(need.length).toBeGreaterThanOrEqual(2);
  // 서로 다른 단계에 설치 필요 스킬을 둘 둔다
  u4.stages[0]!.skills = [...u4.stages[0]!.skills, need[0]!];
  u4.stages[1]!.skills = [...u4.stages[1]!.skills, need[1]!];
  const fake = await renderPresets(snap, "/presets?open=u4");
  const install = vi.spyOn(fake.api, "installSkill");
  const want = [...new Set(u4.stages.flatMap((x) => x.skills))].filter((id) => need.includes(id));
  expect(screen.getByText(`받지 않은 스킬 ${want.length}개`)).toBeTruthy();
  press("받지 않은 스킬 모두 설치");
  await settle();
  expect(install.mock.calls.map(([id]) => id).sort()).toEqual([...want].sort());
  expect(screen.queryByRole("button", { name: "받지 않은 스킬 모두 설치" })).toBeNull();
});

// 검토 결과를 바로 적용하거나 질문에 답하는 시험: 검토는 apply 하나 · ask 하나를 돌려 준다
const APPLY: ReviewItem = { text: "두 단계를 합치세요.", kind: "apply" };
const ASK: ReviewItem = { text: "테스트 단계가 없어요.", kind: "ask", question: "Q" };
async function reviewed(items = { errors: [ASK], suggestions: [APPLY] }) {
  const fake = await renderPresets();
  const reviewUsage = vi.spyOn(fake.api, "reviewUsage").mockResolvedValue({ ...items, writes: [], token: "t" });
  const reviseUsage = vi
    .spyOn(fake.api, "reviseUsage")
    .mockImplementation(async (d) => ({ draft: d, reply: "반영했어요." }));
  press("새 프리셋");
  type("용도", PURPOSE);
  press("보내기");
  await settle();
  await lines(5);
  return { reviewUsage, reviseUsage };
}
const lastText = (revise: { mock: { calls: unknown[][] } }) =>
  (revise.mock.calls.at(-1)![1] as { text: string }[]).at(-1)!.text;

it("적용을 누르면 그 문장으로 첨삭하고 끝나면 다시 검토한다", async () => {
  const { reviewUsage, reviseUsage } = await reviewed();
  expect(reviewUsage).toHaveBeenCalledTimes(1);
  press("적용");
  await settle();
  expect(lastText(reviseUsage)).toBe("검토 의견 적용: 두 단계를 합치세요.");
  expect(reviewUsage).toHaveBeenCalledTimes(2);
});

it("답하기는 질문을 인용하고 답과 함께 보낸다", async () => {
  const { reviseUsage } = await reviewed();
  press("답하기");
  expect(within(screen.getByRole("note", { name: "검토 질문" })).getByText("Q")).toBeTruthy();
  type("바꿀 것", "A");
  press("보내기");
  await settle();
  expect(lastText(reviseUsage)).toBe("검토 질문: Q\n답: A");
  expect(screen.queryByRole("note", { name: "검토 질문" })).toBeNull();
});

it("질문 답하기를 그만두면 인용이 사라진다", async () => {
  await reviewed();
  press("답하기");
  press("질문 답하기 그만두기");
  expect(screen.queryByRole("note", { name: "검토 질문" })).toBeNull();
});

it("적용 응답 전에 직접 고치면 다시 검토하지 않는다", async () => {
  const { reviewUsage, reviseUsage } = await reviewed();
  let finish!: () => void;
  reviseUsage.mockImplementationOnce(
    (d) =>
      new Promise((r) => {
        finish = () => r({ draft: d, reply: "늦은 답" });
      }),
  );
  press("적용");
  fireEvent.change(nameBox(), { target: { value: "직접 고침" } });
  finish();
  await settle();
  expect(reviewUsage).toHaveBeenCalledTimes(1);
  expect(nameBox().value).toBe("직접 고침");
});

it("모두 적용은 바로 적용 항목만 보낸다", async () => {
  const other: ReviewItem = { text: "순서를 바꾸세요.", kind: "apply" };
  const { reviseUsage } = await reviewed({ errors: [ASK, other], suggestions: [APPLY] });
  press("모두 적용");
  await settle();
  expect(lastText(reviseUsage)).toBe("검토 의견 적용: 순서를 바꾸세요.\n두 단계를 합치세요.");
});

it("답하기를 열어 둔 채 적용하면 적용 문장만 보내고 인용 줄이 사라진다", async () => {
  const { reviseUsage } = await reviewed();
  press("답하기");
  press("적용");
  await settle();
  expect(lastText(reviseUsage)).toBe("검토 의견 적용: 두 단계를 합치세요.");
  expect(screen.queryByRole("note", { name: "검토 질문" })).toBeNull();
});

it("답하기 전에 적은 긴 글도 질문과 합쳐 2,000자를 넘기지 않는다", async () => {
  const { reviseUsage } = await reviewed();
  type("바꿀 것", "가".repeat(2000));
  press("답하기");
  press("보내기");
  await settle();
  const sent = lastText(reviseUsage);
  expect(sent.length).toBe(2000);
  expect(sent.startsWith("검토 질문: Q\n답: 가")).toBe(true);
});

it("인용 줄은 항목 문장과 질문을 함께 보여 주고, 질문이 없으면 문장을 한 번만 보여 준다", async () => {
  await reviewed({ errors: [ASK, { text: "옛 서버 문장", kind: "ask" }], suggestions: [] });
  fireEvent.click(screen.getAllByRole("button", { name: "답하기" })[0]!);
  const note = screen.getByRole("note", { name: "검토 질문" });
  expect(within(note).getByText("테스트 단계가 없어요.")).toBeTruthy();
  expect(within(note).getByText("Q")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "답하기" })[1]!);
  expect(within(screen.getByRole("note", { name: "검토 질문" })).getAllByText("옛 서버 문장")).toHaveLength(1);
});
