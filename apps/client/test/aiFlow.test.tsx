import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { AiFlow, Snapshot } from "@cubespace/protocol";
import { afterEach, expect, it } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { actVerb, skillText, textBlocks } from "../src/renderer/model/aiFlow";
import { thinking } from "../src/renderer/model/aiWindow";
import { AiScreen } from "../src/renderer/screens/AiScreen";
import type { ShellApi } from "../src/shell";

afterEach(cleanup);
const shell: ShellApi = {
  pickFolder: () => Promise.resolve(null),
  closeAiWindow: () => {},
  openAiWindow: () => Promise.resolve(),
  openMain: () => Promise.resolve(),
  openAccess: () => Promise.resolve(),
  openLink: () => Promise.resolve(false),
  openAiFile: () => Promise.resolve(),
  onGo: () => () => {},
};
function mount(s: Snapshot) {
  const fake = createFakeApi(s);
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  return fake;
}
const cubeB = (s: Snapshot) => s.cubes.find((c) => c.slot === 1)!;
const withFlow = (s: Snapshot, flow: AiFlow[]): Snapshot => {
  const n = structuredClone(s);
  cubeB(n).ai!.flow = flow;
  return n;
};

it("동사 글과 스킬 글, 말 글 나누기", () => {
  expect(["list", "read", "search", "edit", "run"].map((v) => actVerb(v as "list", false))).toEqual([
    "목록",
    "읽음",
    "찾음",
    "고침",
    "실행",
  ]);
  expect(actVerb("read", true)).toBe("읽는 중");
  expect(skillText("self", false)).toBe("스스로 불러 읽음");
  expect(skillText("user", false)).toBe("직접 불러 읽음");
  expect(skillText("self", true)).toBe("읽는 중");
  expect(textBlocks("a\n1. x\n2. y\n- z")).toEqual([
    { kind: "p", text: "a" },
    { kind: "ol", items: ["x", "y"] },
    { kind: "ul", items: ["z"] },
  ]);
});

it("thinking: run이고 하는 중인 줄이 없을 때만 참", () => {
  const ai = cubeB(FIXTURES.aiRun!).ai!; // c3 search busy
  expect(thinking(ai)).toBe(false);
  expect(thinking({ ...ai, flow: ai.flow.map((f) => (f.kind === "act" ? { ...f, busy: false } : f)) })).toBe(true);
  expect(thinking({ ...ai, phase: "done", flow: [] })).toBe(false);
  expect(thinking({ ...ai, flow: [{ id: "s", kind: "skill", skill: "x", by: "self", busy: true }] })).toBe(false);
});

it("aiRun: 앞 과정 한 줄, 말, 한 일, 하는 중 줄", async () => {
  mount(FIXTURES.aiRun!);
  expect(await screen.findByText("기획 끝")).toBeTruthy();
  const message = screen.getByText("설계 과정을 다음 순서로 진행할게요.").parentElement!;
  expect(within(message).getByText("컴포넌트 구조와 상태 흐름을 정한다").closest("ol")).toBeTruthy();
  const rows = Array.from(document.querySelectorAll(".fact"));
  expect(rows.map((r) => r.textContent)).toEqual(["목록 src/pages", "읽음 Login.tsx", "찾는 중 password"]);
  expect(rows[2]!.getAttribute("aria-busy")).toBe("true");
  expect(rows[0]!.getAttribute("aria-busy")).toBeNull();
  expect(screen.queryByText("생각하는 중")).toBeNull();
});

it("하는 중인 줄이 없으면 맨 아래에 생각하는 중", async () => {
  const s = withFlow(FIXTURES.aiRun!, [{ id: "a", kind: "act", verb: "read", text: "README.md", busy: false }]);
  mount(s);
  expect(await screen.findByText("생각하는 중")).toBeTruthy();
  expect(document.querySelector(".flow")!.lastElementChild!.textContent).toContain("생각하는 중");
});

it("aiDone: 스킬 줄(스킬 이름), 끝 줄 위에 선, 생각하는 중 없음", async () => {
  mount(FIXTURES.aiDone!);
  const sk = (await screen.findByText("frontend-design")).closest(".fact")!;
  expect(sk.textContent).toBe("스킬 frontend-design 스스로 불러 읽음");
  expect(screen.getByRole("separator")).toBeTruthy();
  expect(screen.getByText("구현 과정을 끝냈어요.")).toBeTruthy();
  expect(screen.getByText("비밀번호 보기 단추는 입력칸 오른쪽 끝에 둬요.")).toBeTruthy();
  expect(screen.queryByText("생각하는 중")).toBeNull();
  expect(screen.getByText("이어서 시킬 일을 적어 주세요.")).toBeTruthy();
});

it("스킬 줄: 직접 부른 것과 읽는 중, 이름이 목록에 없으면 id", async () => {
  mount(
    withFlow(FIXTURES.aiRun!, [
      { id: "a", kind: "skill", skill: "anthropics-skills-frontend-design", by: "user", busy: false },
      { id: "b", kind: "skill", skill: "anthropics-skills-theme-factory", by: "self", busy: true },
      { id: "c", kind: "skill", skill: "no-such", by: "self", busy: false },
    ]),
  );
  await screen.findByText("frontend-design");
  expect(Array.from(document.querySelectorAll(".fact")).map((r) => r.textContent)).toEqual([
    "스킬 frontend-design 직접 불러 읽음",
    "스킬 theme-factory 읽는 중",
    "스킬 no-such 스스로 불러 읽음",
  ]);
  expect(document.querySelectorAll(".fact")[1]!.getAttribute("aria-busy")).toBe("true");
});

it("halt는 멈춤 글, fail은 error가 alert로", async () => {
  const h = structuredClone(FIXTURES.aiRun!);
  cubeB(h).ai!.phase = "halt";
  mount(h);
  expect(await screen.findByText("멈췄어요. 여기까지 한 일은 남아 있어요.")).toBeTruthy();
  cleanup();
  mount(FIXTURES.aiFail!);
  expect((await screen.findByRole("alert")).textContent).toBe("Codex가 꺼졌어요");
});

it("전체 과정 at=2이면 과정 줄의 셋째가 지금, 앞 둘은 끝남", async () => {
  const s = structuredClone(FIXTURES.aiRun!);
  cubeB(s).ai!.at = 2;
  mount(s);
  const items = within(await screen.findByRole("list", { name: "과정" })).getAllByRole("listitem");
  expect(items[2]!.getAttribute("aria-current")).toBe("step");
  expect(items[0]!.getAttribute("aria-current")).toBeNull();
  expect(items[1]!.getAttribute("aria-current")).toBeNull();
});

function setBox(el: HTMLElement, top: number, height: number, client: number) {
  let t = top;
  const h = height;
  Object.defineProperty(el, "scrollTop", { configurable: true, get: () => t, set: (v: number) => (t = v) });
  Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => h });
  Object.defineProperty(el, "clientHeight", { configurable: true, get: () => client });
  fireEvent.scroll(el);
  return { top: () => t };
}

it("줄이 늘면 끝에 있을 때만 따라가고, 위로 굴려 둔 동안은 따라가지 않는다", async () => {
  const fake = mount(FIXTURES.aiRun!);
  await screen.findByText("기획 끝");
  const aim = document.querySelector<HTMLElement>(".aim")!;
  const more = (n: number): Snapshot =>
    withFlow(FIXTURES.aiRun!, [
      ...cubeB(FIXTURES.aiRun!).ai!.flow,
      ...Array.from({ length: n }, (_, i): AiFlow => ({ id: `x${n}${i}`, kind: "say", text: `줄 ${n}${i}` })),
    ]);
  const box = setBox(aim, 700, 1000, 300); // 끝(1000-700-300=0)
  act(() => fake.push(more(1)));
  await screen.findByText("줄 10");
  expect(box.top()).toBe(1000);
  // 위로 굴림
  const up = setBox(aim, 100, 1100, 300);
  act(() => fake.push(more(2)));
  await screen.findByText("줄 21");
  expect(up.top()).toBe(100);
  // 끝에서 40px 안이면 따라간다
  const near = setBox(aim, 770, 1100, 300); // 30px 남음
  act(() => fake.push(more(3)));
  await screen.findByText("줄 32");
  expect(near.top()).toBe(1100);
});
