import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { afterEach, expect, it } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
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
const ID1 = "anthropics-skills-frontend-design";
const N1 = "frontend-design"; // 목록에 있는 이름. 목록에 없는 스킬은 id로 보인다
const ai = (s: Snapshot) => s.cubes.find((c) => c.slot === 1)!.ai!;
const done = (edit?: (s: Snapshot) => void): Snapshot => {
  const s = structuredClone(FIXTURES.aiDone!);
  s.cloud = { on: true, share: false };
  ai(s).read = [
    { id: ID1, version: 1 },
    { id: "other-skill", version: 2 },
  ];
  edit?.(s);
  return s;
};
function mount(s: Snapshot) {
  const fake = createFakeApi(s);
  const calls: unknown[][] = [];
  const api = {
    ...fake.api,
    sendFeedback: (...a: Parameters<typeof fake.api.sendFeedback>) => {
      calls.push(a);
      return fake.api.sendFeedback(...a);
    },
  };
  render(<AiScreen api={api} shell={shell} slot={1} />);
  return calls;
}
const group = (name: string) => screen.findByRole("radiogroup", { name });
const HEAD = "이번에 쓴 스킬은 어땠나요?";

it("끝난 작업에서 읽은 스킬마다 평가 줄이 보인다", async () => {
  mount(done());
  expect(await screen.findByRole("heading", { name: HEAD })).toBeTruthy();
  expect(await group(`${N1} 평가`)).toBeTruthy();
  const g = await group("other-skill 평가");
  expect(within(g).getAllByRole("radio").length).toBe(4);
  for (const n of ["만족", "불만족", "버그", "충돌"]) expect(within(g).getByRole("radio", { name: n })).toBeTruthy();
});

it("도는 중 · 클라우드 꺼짐 · 읽은 스킬 없음이면 안 보인다", async () => {
  mount(done((s) => (ai(s).phase = "run")));
  await screen.findByRole("main");
  expect(screen.queryByText(HEAD)).toBeNull();
  cleanup();
  mount(done((s) => (s.cloud = { on: false, share: false })));
  await screen.findByRole("main");
  expect(screen.queryByText(HEAD)).toBeNull();
  cleanup();
  mount(done((s) => (ai(s).read = [])));
  await screen.findByRole("main");
  expect(screen.queryByText(HEAD)).toBeNull();
});

it("만족을 골라 보내면 sendFeedback(slot, [{ skill, kind: good }])", async () => {
  const calls = mount(done());
  const g = await group(`${N1} 평가`);
  fireEvent.click(within(g).getByRole("radio", { name: "만족" }));
  fireEvent.click(screen.getByRole("button", { name: "평가 보내기" }));
  await waitFor(() => expect(calls).toEqual([[1, [{ skill: ID1, kind: "good" }]]]));
});

it("충돌은 다른 읽은 스킬을 골라야 보낼 수 있다", async () => {
  const calls = mount(done());
  const g = await group(`${N1} 평가`);
  const send = screen.getByRole("button", { name: "평가 보내기" }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.click(within(g).getByRole("radio", { name: "충돌" }));
  expect(send.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(`${N1}와 충돌한 스킬`), { target: { value: "other-skill" } });
  expect(send.disabled).toBe(false);
  fireEvent.click(send);
  await waitFor(() => expect(calls).toEqual([[1, [{ skill: ID1, kind: "conflict", with: "other-skill" }]]]));
});

it("스킬이 하나면 충돌을 고를 수 없다", async () => {
  mount(done((s) => (ai(s).read = [{ id: ID1, version: 1 }])));
  const g = await group(`${N1} 평가`);
  expect((within(g).getByRole("radio", { name: "충돌" }) as HTMLInputElement).disabled).toBe(true);
});

it("보낸 뒤 평가를 보냈어요가 보인다", async () => {
  mount(done());
  const g = await group(`${N1} 평가`);
  fireEvent.click(within(g).getByRole("radio", { name: "버그" }));
  fireEvent.click(screen.getByRole("button", { name: "평가 보내기" }));
  expect(await screen.findByText("평가를 보냈어요.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "평가 보내기" })).toBeNull();
});
