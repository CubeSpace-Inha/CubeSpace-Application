import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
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
const pickSkill = (re: RegExp) => {
  press("스킬 넣기");
  fireEvent.click(within(screen.getByRole("group", { name: "넣을 스킬" })).getByRole("button", { name: re }));
};

it("[새 프리셋] 바로 뒤에는 첫 말과 견본 용도와 글 상자가 있다", async () => {
  await renderPresets();
  expect(screen.queryByRole("textbox", { name: "용도" })).toBeNull();
  press("새 프리셋");
  expect(screen.getByText(/어떤 일에 쓸 프리셋을 만들까요/)).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "용도" })).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /견본|개발|슬라이드|데이터/ }).length).toBeGreaterThan(0);
  expect(within(sheet()).getByText("왼쪽에서 새 프리셋을 시작하거나 저장한 프리셋을 고르세요.")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "용도" }));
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
  expect(screen.getByText(/오른쪽에서 할 일을 고치고 스킬을 넣거나 빼세요/)).toBeTruthy();
  expect(nameBox().value).toBe(PURPOSE);
  expect((screen.getByRole("button", { name: "보내기" }) as HTMLButtonElement).disabled).toBe(false);
});

it("과정을 맡는 AI는 GPT로 보인다", async () => {
  await finished();
  expect(within(screen.getByRole("list", { name: "만든 과정" })).getAllByText(/GPT가 맡아요/)).toHaveLength(4);
  expect(within(sheet()).getByText("GPT가 맡아요")).toBeTruthy();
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
  fireEvent.click(within(screen.getByRole("navigation", { name: "화면" })).getByRole("button", { name: "AI" }));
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

it("견본 용도를 누르면 그 글로 보낸다", async () => {
  await renderPresets();
  press("새 프리셋");
  const first = screen.getAllByRole("button").find((b) => b.className === "btn sm")!;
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
  press("저장");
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
  fireEvent.click(within(screen.getByRole("group", { name: "담을 범위" })).getByRole("button", { name: "구현" }));
  press("큐브 B");
  expect(screen.getByRole("button", { name: "큐브 B" }).textContent).toContain("구현만");
  press("저장");
  await settle();
  expect(add).toHaveBeenCalledWith(1, { usage: "u6", stage: "implement" });
});

it("새 프리셋은 큐브를 고르지 않아도 전환 목록에 생긴다", async () => {
  await finished();
  press("저장");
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
  press("저장");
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
  press("저장");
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
  press("저장");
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
  press("고친 판 저장");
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

it("저장한 프리셋에서 스킬을 넣으면 바로 판이 오른다", async () => {
  await renderPresets("good", "/presets?open=u4");
  expect(screen.getByRole("button", { name: "스킬 넣기" }).getAttribute("aria-expanded")).toBe("false");
  pickSkill(/frontend-design/); // 이미 받은 스킬
  await settle();
  expect(status()).toBe("‘발표 자료’ 프리셋을 2판으로 저장했어요");
  expect(screen.queryByRole("group", { name: "넣을 스킬" })).toBeNull();
  expect(within(sheet()).getByText("frontend-design")).toBeTruthy();
});

it("저장한 프리셋의 스킬을 빼면 판이 오른다", async () => {
  await renderPresets("good", "/presets?open=u4");
  pickSkill(/frontend-design/);
  await settle();
  press("기획에서 frontend-design 빼기");
  await settle();
  expect(status()).toBe("‘발표 자료’ 프리셋을 3판으로 저장했어요");
  expect(within(sheet()).getByText("스킬 없음")).toBeTruthy();
});

it("넣을 목록은 그 과정에 없는 스킬 전부이고 표지가 있다", async () => {
  await renderPresets("good", "/presets?open=u4");
  press("스킬 넣기");
  const rows = within(screen.getByRole("group", { name: "넣을 스킬" })).getAllByRole("button");
  expect(rows).toHaveLength(4);
  const by = (n: string) => rows.find((r) => r.textContent!.includes(n))!;
  expect(by("theme-factory").textContent).toContain("설치 필요");
  expect(by("theme-factory").textContent).toContain("스킬");
  expect(by("my-notes").textContent).toContain("내 PC");
  expect(by("my-notes").textContent).toContain("검증 안 됨");
  expect(by("frontend-design").textContent).not.toContain("설치 필요");
});

const withState = (state: Record<string, "hidden" | "revoked">): Snapshot => ({
  ...FIXTURES.good!,
  skills: FIXTURES.good!.skills.map((k) => (state[k.name] ? { ...k, state: state[k.name] } : k)),
});

it("스킬 넣기 목록에 숨긴 · 철회된 스킬이 없다", async () => {
  await renderPresets(withState({ "theme-factory": "hidden", "brand-guidelines": "revoked" }), "/presets?open=u4");
  press("스킬 넣기");
  const rows = within(screen.getByRole("group", { name: "넣을 스킬" })).getAllByRole("button");
  expect(rows).toHaveLength(2);
  expect(
    rows.some((r) => r.textContent!.includes("theme-factory") || r.textContent!.includes("brand-guidelines")),
  ).toBe(false);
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
  pickSkill(/theme-factory/);
  const ask = screen.getByRole("dialog", { name: "스킬 받기" });
  expect(within(ask).getByText("theme-factory")).toBeTruthy();
  expect(within(ask).getByText(/github\.com\/anthropics\/skills\/tree\/.*\/skills\/theme-factory/)).toBeTruthy();
  expect(within(ask).getByText("Apache-2.0")).toBeTruthy();
  expect(install).not.toHaveBeenCalled();
  fireEvent.click(within(ask).getByRole("button", { name: "받기" }));
  await settle();
  expect(install).toHaveBeenCalledWith("anthropics-skills-theme-factory");
  expect(status()).toBe("‘발표 자료’ 프리셋을 2판으로 저장했어요");
  const chip = within(sheet()).getByText("theme-factory");
  expect(chip.querySelector("small")!.textContent).toBe("스킬"); // 받았으니 설치 필요가 아니다
});

it("확인에서 그만두면 받지 않고 목록으로 돌아간다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  const install = vi.spyOn(fake.api, "installSkill");
  pickSkill(/theme-factory/);
  press("그만두기");
  expect(install).not.toHaveBeenCalled();
  expect(screen.getByRole("group", { name: "넣을 스킬" })).toBeTruthy();
});

it("묻기를 꺼 두면 묻지 않고 받는다", async () => {
  const s = structuredClone(FIXTURES.good!);
  s.settings.prefs.askInstall = false;
  const fake = await renderPresets(s, "/presets?open=u4");
  const install = vi.spyOn(fake.api, "installSkill");
  pickSkill(/theme-factory/);
  await settle();
  expect(screen.queryByRole("dialog", { name: "스킬 받기" })).toBeNull();
  expect(install).toHaveBeenCalledTimes(1);
  expect(within(sheet()).getByText("theme-factory")).toBeTruthy();
});

it("통신이 안 돼 받지 못하면 알리고, 스킬은 프리셋에 설치 필요로 남는다", async () => {
  const fake = await finished();
  fake.api.installSkill = () => Promise.reject(new Error("지금은 받을 수 없어요"));
  pickSkill(/theme-factory/);
  fireEvent.click(screen.getByRole("button", { name: "받기" }));
  await settle();
  expect(status()).toBe("지금은 받을 수 없어요");
  const chip = within(sheet()).getByText("theme-factory");
  expect(chip.querySelector("small")!.textContent).toBe("설치 필요");
});

it("받은 파일이 목록과 달라 받지 못하면 알리기만 하고 넣지 않는다", async () => {
  const fake = await finished();
  fake.api.installSkill = () => Promise.reject(new Error("받은 파일이 목록과 달라요"));
  pickSkill(/theme-factory/);
  fireEvent.click(screen.getByRole("button", { name: "받기" }));
  await settle();
  expect(status()).toBe("받은 파일이 목록과 달라요");
  expect(within(sheet()).queryByText("theme-factory")).toBeNull();
  expect(screen.queryByRole("dialog", { name: "스킬 받기" })).toBeNull();
});

it("통신이 안 되는데 저장한 프리셋이면 설치 필요로 넣어 저장하고 그렇게 알린다", async () => {
  const fake = await renderPresets("good", "/presets?open=u4");
  fake.api.installSkill = () => Promise.reject(new Error("지금은 받을 수 없어요"));
  pickSkill(/theme-factory/);
  fireEvent.click(screen.getByRole("button", { name: "받기" }));
  await settle();
  expect(status()).toBe("지금은 받을 수 없어요. 스킬은 설치 필요로 넣고 2판으로 저장했어요");
  expect(within(sheet()).getByText("theme-factory").querySelector("small")!.textContent).toBe("설치 필요");
});

it("받는 동안 다른 프리셋을 고치기 시작하면 받은 스킬을 그 초안에 넣지 않고 알린다", async () => {
  const fake = await finished();
  let finish!: () => void;
  fake.api.installSkill = () => new Promise<void>((r) => (finish = r));
  fireEvent.click(within(screen.getByRole("group", { name: "과정" })).getByRole("button", { name: /기획/ }));
  pickSkill(/theme-factory/);
  fireEvent.click(screen.getByRole("button", { name: "받기" }));
  await settle();
  fireEvent.click(within(lib()).getByRole("button", { name: /^발표 자료 프리셋/ }));
  press("고치기");
  finish();
  await settle();
  const told = screen.queryByRole("status")?.textContent;
  const save = vi.spyOn(fake.api, "saveUsage");
  press("고친 판 저장");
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
  pickSkill(/theme-factory/);
  fireEvent.click(screen.getByRole("button", { name: "받기" }));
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
  press("저장");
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

it("저장한 프리셋의 스킬을 바꾸는 저장을 기다리는 동안 스킬 단추가 잠겨 두 번째 바꾸기가 묻히지 않는다", async () => {
  const s = structuredClone(FIXTURES.good!);
  s.usages.find((u) => u.id === "u4")!.stages[0]!.skills = ["anthropics-skills-frontend-design", "pc-my-notes"];
  const fake = await renderPresets(s, "/presets?open=u4");
  const real = fake.api.saveUsage;
  let go!: () => void;
  fake.api.saveUsage = (d, id) => new Promise((res) => (go = () => res(real(d, id))));
  const second = () => screen.getByRole("button", { name: "기획에서 my-notes 빼기" }) as HTMLButtonElement;
  const add = () => screen.getByRole("button", { name: "스킬 넣기" }) as HTMLButtonElement;
  press("기획에서 frontend-design 빼기");
  expect([second().disabled, add().disabled]).toEqual([true, true]);
  go();
  await settle();
  expect(status()).toBe("‘발표 자료’ 프리셋을 2판으로 저장했어요");
  expect([second().disabled, add().disabled]).toEqual([false, false]);
  press("기획에서 my-notes 빼기");
  go();
  await settle();
  expect(within(sheet()).getByText("스킬 없음")).toBeTruthy();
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
  expect(screen.getByText("검토에서 성능도 봐 줘", { selector: ".u" })).toBeTruthy();
  expect(screen.getByText("검토 과정에 한 줄로 넣었어요. 오른쪽에서 문장을 다듬거나 지울 수 있어요.")).toBeTruthy();
  const pipe = screen.getByRole("group", { name: "과정" });
  expect(within(pipe).getByRole("button", { name: /검토/ }).getAttribute("aria-pressed")).toBe("true");
  expect((screen.getByRole("textbox", { name: "검토 할 일 4" }) as HTMLInputElement).value).toBe(
    "검토에서 성능도 봐 줘",
  );
});

it("과정 이름이 없는 말은 일하는 태도에 들어간다", async () => {
  await finished();
  type("바꿀 것", "꼼꼼하게");
  press("보내기");
  expect(screen.getByText(/어느 과정인지 없어서 일하는 태도에 넣었어요/)).toBeTruthy();
  expect(within(sheet()).getByText("꼼꼼하게")).toBeTruthy();
});

it("저장한 프리셋에서 말로 고치면 초안으로 불러와 고친다", async () => {
  await renderPresets("good", "/presets?open=u4");
  type("바꿀 것", "기획에 청중 수준도 적어 줘");
  press("보내기");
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
  pickSkill(/theme-factory/);
  expect(screen.getByRole("dialog", { name: "스킬 받기" })).toBeTruthy();
  const next = structuredClone(FIXTURES.good!);
  next.cubes[0]!.battPct = 33;
  act(() => fake.push(next));
  expect(msgs.scrollTop).toBe(37);
  expect(screen.getByRole("dialog", { name: "스킬 받기" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "그만두기" }));
  act(() => fake.push({ ...next, skills: next.skills.map((k) => ({ ...k })) }));
  expect(screen.getByRole("group", { name: "넣을 스킬" })).toBeTruthy(); // 목록도 열려 있다
});

it("다른 화면에 다녀와도 초안과 대화가 남는다", async () => {
  await finished();
  fireEvent.change(nameBox(), { target: { value: "내가 고친 이름" } });
  press("홈");
  expect(screen.queryByRole("textbox", { name: "프리셋 이름" })).toBeNull();
  press("설정");
  fireEvent.click(within(screen.getByRole("navigation", { name: "화면" })).getByRole("button", { name: "AI" }));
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
  fake.api.saveUsage = async (d, id) => {
    const r = await other.api.saveUsage(d, id);
    setTimeout(() => fake.push(next), 0);
    return r;
  };
  press("고치기");
  press("고친 판 저장");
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
  expect(items.map((x) => x.textContent)).toEqual([
    "큰 작업기획부터 검토까지 과정 넷을 차례로 거쳐요",
    "작은 작업한 번에 끝내요. 할 일은 키워드로 정해요",
  ]);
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
  expect((screen.getByRole("button", { name: "저장" }) as HTMLButtonElement).disabled).toBe(true);
  await tick(750);
  expect(done()).toBe(2);
  expect((screen.getByRole("button", { name: "저장" }) as HTMLButtonElement).disabled).toBe(false);
  expect((screen.getByRole("button", { name: "보내기" }) as HTMLButtonElement).disabled).toBe(false);
  expect(within(sheet()).getByRole("heading", { name: "큐브에 담기" })).toBeTruthy();
  // 고른 과정은 0번에 머문다
  expect(within(within(sheet()).getByRole("group", { name: "과정" })).getAllByRole("button")).toHaveLength(1);
  expect(within(sheet()).getByText("바로 하기", { selector: ".sdh b" })).toBeTruthy();
});

it("작은 작업 초안의 말풍선은 작은 작업이라고 쓴다", async () => {
  await smallFinished();
  expect(screen.getByText(/작은 작업으로 만들어요/)).toBeTruthy();
  expect(screen.getByText(/할 일 키워드 3개/)).toBeTruthy();
  expect(screen.getByText("오른쪽에서 키워드와 스킬을 넣거나 빼세요. 더할 키워드를 아래에 적어도 돼요.")).toBeTruthy();
});

it("작은 작업 칸은 할 일이 키워드 칩이고 키워드 더하기는 16자에서 잘린다", async () => {
  await smallFinished();
  const sh = within(sheet());
  expect(sh.queryByRole("textbox", { name: /할 일 1/ })).toBeNull();
  expect(sh.getByText("오타 찾기", { selector: ".chipx" })).toBeTruthy();
  const add = sh.getByRole("textbox", { name: "할 일 키워드 더하기" }) as HTMLInputElement;
  expect(add.maxLength).toBe(16);
  fireEvent.keyDown(add, { key: "Enter", target: { value: "가나다라마바사아자차카타파하가나다라마바" } });
  expect(sh.getByText("가나다라마바사아자차카타파하가나", { selector: ".chipx" })).toBeTruthy();
  fireEvent.click(sh.getByRole("button", { name: "오타 찾기 빼기" }));
  expect(sh.queryByText("오타 찾기", { selector: ".chipx" })).toBeNull();
});

it("작은 작업 초안에 글을 보내면 키워드로 더한다", async () => {
  await smallFinished();
  type("바꿀 것", "맞춤법 보기 그리고 아주아주아주 긴 키워드 문장입니다");
  press("보내기");
  await settle();
  expect(screen.getByText("할 일 키워드로 넣었어요. 오른쪽에서 뺄 수 있어요.")).toBeTruthy();
  expect(within(sheet()).getByText("맞춤법 보기 그리고 아주아주아", { selector: ".chipx" })).toBeTruthy();
  expect(sizeBtn().textContent).toBe("작은 작업");
});

it("작은 작업을 담을 때는 범위 고르기가 없고 전체 과정으로 담긴다", async () => {
  const fake = await smallFinished();
  expect(within(sheet()).queryByRole("group", { name: "담을 범위" })).toBeNull();
  const add = vi.spyOn(fake.api, "addCubeSetting");
  press("큐브 C");
  press("저장");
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
    screen
      .getAllByRole("button")
      .filter((b) => b.className === "btn sm")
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
  press("저장");
  await settle();
  expect(sizeBtn().disabled).toBe(true);
  expect(sizeBtn().textContent).toBe("작은 작업");
  expect(within(sheet()).queryByRole("group", { name: "담을 범위" })).toBeNull();
  expect(within(sheet()).getByText("간단")).toBeTruthy();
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
  press("고친 판 저장");
  await settle();
  expect(save.mock.calls[0]![0].plan).toEqual(plan);
  expect(save.mock.calls[0]![0]).not.toHaveProperty("from");
});
