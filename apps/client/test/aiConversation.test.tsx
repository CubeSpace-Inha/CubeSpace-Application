import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AiConversation, AiHistoryRecord, AiRun } from "@cubespace/protocol";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { OK } from "../src/renderer/dev/fixtures";
import { staleNote, turns } from "../src/renderer/model/conversation";
import { AiScreen } from "../src/renderer/screens/AiScreen";
import type { ShellApi } from "../src/shell";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const shell: ShellApi = {
  pickFolder: () => Promise.resolve(null),
  openMain: () => Promise.resolve(),
  closeAiWindow: () => {},
  openAiWindow: () => Promise.resolve(),
  openAccess: () => Promise.resolve(),
  openLink: () => Promise.resolve(false),
  openAiFile: () => Promise.resolve(),
  onGo: () => () => {},
};
type Fake = ReturnType<typeof createFakeApi>;
const fresh = () => createFakeApi(structuredClone(OK));

// 큐브 B(슬롯 1)의 작업을 지정한 답으로 끝낸다
async function finish(fake: Fake, answer: string) {
  const s = structuredClone(await fake.api.getSnapshot());
  const ai = s.cubes[1]!.ai!;
  ai.flow = [{ id: `end-${ai.id}`, kind: "end", text: answer }];
  ai.phase = "done";
  fake.push(s);
}
// 요청 하나를 시키고 끝낸 대화를 만든 뒤 id를 돌려준다
async function done(fake: Fake, task: string, answer: string) {
  await fake.api.startAi(1, task);
  await finish(fake, answer);
  return (await fake.api.getSnapshot()).cubes[1]!.conversation!;
}
const drawer = () => screen.getByRole("navigation", { name: "대화 목록" });
const ready = () => screen.findByRole("navigation", { name: "대화 목록" });
// 항목 단추의 이름은 제목 뒤에 큐브 · 상태가 붙는다(메뉴 단추 "제목 메뉴"와 구분)
const itemName = (title: string) => ({ name: new RegExp(`^${title}\\s*큐브`) });
const item = (title: string) => within(drawer()).findByRole("button", itemName(title));
const turn = (name: string) => screen.findByRole("heading", { name });
const box = () =>
  screen.findByRole("textbox", { name: /^(이번에 할 일|이어서 시킬 일)$/ }) as Promise<HTMLTextAreaElement>;

it("끝난 뒤 이어서 시키면 앞 요청과 답이 화면에 남는다", async () => {
  const fake = fresh();
  await done(fake, "첫 요청", "첫 답이에요");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await turn("첫 요청");
  expect(await screen.findByText("첫 답이에요")).toBeTruthy();
  fireEvent.change(await box(), { target: { value: "둘째 요청" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  await turn("둘째 요청");
  expect(screen.getByRole("heading", { name: "첫 요청" })).toBeTruthy();
  expect(screen.getByText("첫 답이에요")).toBeTruthy();
});

it("대화 목록에서 지난 대화를 열면 모든 작업이 보이고 이어서 시킬 수 있다", async () => {
  const fake = fresh();
  const old = await done(fake, "옛 요청", "옛 답");
  await fake.api.startAi(1, "옛 요청 둘째");
  await finish(fake, "옛 답 둘째");
  await fake.api.openAiConversation(1, null);
  await done(fake, "지금 요청", "지금 답");
  const start = vi.spyOn(fake.api, "startAi");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await turn("지금 요청");
  await ready();
  fireEvent.click(await item("옛 요청"));
  await turn("옛 요청 둘째");
  expect(screen.getByRole("heading", { name: "옛 요청" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "지금 요청" })).toBeNull();
  expect(screen.getByText("옛 답")).toBeTruthy();
  fireEvent.change(await box(), { target: { value: "옛 대화 이어서" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  await turn("옛 대화 이어서");
  expect(start).toHaveBeenCalledWith(1, "옛 대화 이어서", undefined, undefined, old);
  expect((await fake.api.getAiConversation(old)).runs).toHaveLength(3);
});

it("검색어가 맞는 대화만 보이고 맞은 글자를 강조한다", async () => {
  const fake = fresh();
  await done(fake, "로그인 단추", "답 하나");
  await fake.api.openAiConversation(1, null);
  await done(fake, "회원가입 폼", "답 둘");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await ready();
  await item("로그인 단추");
  fireEvent.change(within(drawer()).getByRole("searchbox", { name: "대화 검색" }), { target: { value: "로그인" } });
  await waitFor(() => expect(within(drawer()).queryByRole("button", itemName("회원가입 폼"))).toBeNull());
  expect(within(drawer()).getByRole("button", itemName("로그인 단추"))).toBeTruthy();
  expect(drawer().querySelector("mark")?.textContent).toBe("로그인");
  fireEvent.change(within(drawer()).getByRole("searchbox", { name: "대화 검색" }), { target: { value: "없는말" } });
  expect(await within(drawer()).findByText("찾는 대화가 없어요")).toBeTruthy();
});

it("삭제는 한 번 더 묻고 지운다", async () => {
  const fake = fresh();
  await done(fake, "지울 대화", "답 하나");
  await fake.api.openAiConversation(1, null);
  await done(fake, "남길 대화", "답 둘");
  const remove = vi.spyOn(fake.api, "deleteAiConversation");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await ready();
  await item("지울 대화");
  fireEvent.click(within(drawer()).getByRole("button", { name: "지울 대화 메뉴" }));
  fireEvent.click(within(drawer()).getByRole("menuitem", { name: "삭제" }));
  expect(within(drawer()).getByText("삭제할까요? 되돌릴 수 없어요")).toBeTruthy();
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(within(drawer()).getByRole("button", { name: "삭제" }));
  await waitFor(() => expect(within(drawer()).queryByRole("button", itemName("지울 대화"))).toBeNull());
  expect(remove).toHaveBeenCalledOnce();
  expect(within(drawer()).getByRole("button", itemName("남길 대화"))).toBeTruthy();
});

it("진행 중 대화는 삭제 대신 이유를 보인다", async () => {
  const fake = fresh();
  await fake.api.startAi(1, "도는 중인 대화");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await ready();
  await item("도는 중인 대화");
  fireEvent.click(within(drawer()).getByRole("button", { name: "도는 중인 대화 메뉴" }));
  fireEvent.click(within(drawer()).getByRole("menuitem", { name: "삭제" }));
  fireEvent.click(within(drawer()).getByRole("button", { name: "삭제" }));
  expect((await within(drawer()).findByRole("alert")).textContent).toContain("진행 중인 작업이 있는 대화");
  expect(within(drawer()).getByRole("button", itemName("도는 중인 대화"))).toBeTruthy();
});

it("일하는 중 다른 대화를 열면 읽기만 되고 돌아가기 단추가 있다", async () => {
  const fake = fresh();
  await done(fake, "끝난 대화", "끝난 답");
  await fake.api.openAiConversation(1, null);
  await fake.api.startAi(1, "도는 대화");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await turn("도는 대화");
  await ready();
  fireEvent.click(await item("끝난 대화"));
  await turn("끝난 대화");
  expect(screen.queryByRole("heading", { name: "도는 대화" })).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "진행 중인 대화로 돌아가기" }));
  await turn("도는 대화");
  expect(await box()).toBeTruthy();
});

it("과정 기록이 없는 옛 기록은 단계 결과를 보이고 저장 실패 경고를 보인다", async () => {
  const fake = fresh();
  const id = await done(fake, "옛 기록 요청", "무시될 답");
  await fake.api.openAiConversation(1, null);
  await fake.api.openAiConversation(1, id);
  const record = {
    id,
    conversation: id,
    slot: 1,
    cube: "B",
    mac4: "0000",
    started: Date.now(),
    name: "버그 고치기",
    task: "옛 기록 요청",
    at: 1,
    phase: "done",
    stages: [
      { title: "기획", result: "기획 결과 본문" },
      { title: "구현", result: "구현 결과 본문" },
    ],
    attachmentNames: [],
    questions: [],
    unsaved: true,
  } satisfies AiHistoryRecord;
  vi.spyOn(fake.api, "getAiConversation").mockResolvedValue({ id, runs: [record] } satisfies AiConversation);
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  expect((await screen.findAllByText("기획 결과 본문")).length).toBeGreaterThan(0);
  expect(screen.getByText("구현 결과 본문")).toBeTruthy(); // 마지막 단계 결과는 답
  expect((await screen.findByRole("alert")).textContent).toContain("기록을 디스크에 저장하지 못했어요");
});

it("답 복사는 원문 마크다운을 클립보드에 넣는다", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  const saved = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  onTestFinished(() => {
    if (saved) Object.defineProperty(navigator, "clipboard", saved);
    else Reflect.deleteProperty(navigator, "clipboard");
  });
  const fake = fresh();
  await done(fake, "복사할 요청", "**굵게** 쓴 답");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "답 복사" }));
  expect(writeText).toHaveBeenCalledWith("**굵게** 쓴 답");
});

it("대화 목록은 접고 펼친 상태를 큐브 창마다 기억하고 좁은 창에서는 겹쳐 열린다", async () => {
  const fake = fresh();
  await done(fake, "기억할 대화", "답");
  const { unmount } = render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "대화 목록 접기" }));
  expect(screen.queryByRole("navigation", { name: "대화 목록" })).toBeNull();
  unmount();
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  fireEvent.click(await screen.findByRole("button", { name: "대화 목록 펼치기" }));
  expect(drawer()).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "대화 목록 열기" }));
  expect(drawer().getAttribute("data-overlay")).toBe("true");
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(drawer().getAttribute("data-overlay")).toBeNull());
});

it("지금 작업이 기록의 같은 작업보다 앞선다", () => {
  const record = {
    id: "r1",
    conversation: "r1",
    slot: 1,
    cube: "B",
    mac4: "0000",
    started: 1000,
    name: "프리셋",
    task: "옛 요청",
    at: 0,
    phase: "run",
    stages: [{ title: "기획" }],
    attachmentNames: [],
    questions: [],
  } satisfies AiHistoryRecord;
  const ai = {
    id: "r1",
    phase: "done",
    task: "새 요청",
    name: "프리셋",
    stages: [{ key: "plan", title: "기획", access: "read", skills: [] }],
    flow: [{ id: "e", kind: "end", text: "지금 답" }],
  } as unknown as AiRun;
  const list = turns({ id: "r1", runs: [record, { ...record, id: "r2", started: 2000 }] }, ai);
  expect(list.map((t) => t.id)).toEqual(["r1", "r2"]);
  expect(list[0]).toMatchObject({ task: "새 요청", phase: "done", answer: "지금 답", meta: { at: 1000, cube: "B" } });
  expect(turns(null, ai, "B")).toHaveLength(1);
});

it("다시 연 기록의 답은 잘린 과정 글이 아니라 저장된 마지막 단계 결과 전문이다", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  const saved = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  onTestFinished(() => {
    if (saved) Object.defineProperty(navigator, "clipboard", saved);
    else Reflect.deleteProperty(navigator, "clipboard");
  });
  const full = `${"가".repeat(4000)}끝 여섯 글자`;
  const base: Omit<AiHistoryRecord, "id" | "task" | "at" | "phase" | "stages"> = {
    conversation: "r1",
    slot: 1,
    cube: "B",
    mac4: "0000",
    started: 1000,
    name: "프리셋",
    attachmentNames: [],
    questions: [],
  };
  const long = {
    ...base,
    id: "r1",
    task: "긴 답 요청",
    at: 0,
    phase: "done",
    stages: [{ title: "기획", result: full }],
    flow: [{ id: "e1", kind: "end", text: full.slice(0, 4000) }],
  } satisfies AiHistoryRecord;
  const failed = {
    ...base,
    id: "r2",
    task: "둘째 단계에서 실패한 요청",
    at: 1,
    phase: "fail",
    stages: [
      { title: "기획", result: "기획 답" },
      { title: "구현", partial: "구현 중간 말" },
    ],
    flow: [
      { id: "e2", kind: "end", text: "기획 답" },
      { id: "s2", kind: "say", text: "구현 중간 말" },
    ],
  } satisfies AiHistoryRecord;
  const silent = {
    ...failed,
    id: "r3",
    stages: [{ title: "기획", result: "기획 답" }, { title: "구현" }],
    flow: [{ id: "e3", kind: "end", text: "기획 답" }],
  } satisfies AiHistoryRecord;
  const [a, b, c] = turns({ id: "r1", runs: [long, failed, silent] }, undefined);
  expect(a!.answer).toBe(full);
  expect(a!.flow).toEqual([]);
  expect(b!.answer).toBe("구현 중간 말");
  expect(b!.flow.map((f) => f.id)).toEqual(["e2"]);
  expect(c!.answer).toBeUndefined(); // 앞 단계 답을 작업 전체의 답으로 올리지 않는다

  const fake = fresh();
  const id = await done(fake, "긴 답 요청", full.slice(0, 4000));
  vi.spyOn(fake.api, "getAiConversation").mockResolvedValue({
    id,
    runs: [{ ...(await fake.api.getAiConversation(id)).runs[0]!, stages: [{ title: "기획", result: full }] }],
  });
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await screen.findByText(full);
  fireEvent.click(screen.getByRole("button", { name: "답 복사" }));
  expect(writeText).toHaveBeenCalledWith(full);
});

it("첨부를 읽는 사이 다른 대화를 열면 요청을 그 대화에 넣지 않고 거절한다", async () => {
  const fake = fresh();
  const a = await done(fake, "대화 A", "A 답");
  await fake.api.openAiConversation(1, null);
  const b = await done(fake, "대화 B", "B 답");
  await fake.api.openAiConversation(1, a);
  // 파일 읽기를 붙잡아 둔다
  let release = () => {};
  const read = vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(function (this: FileReader) {
    release = () => {
      Object.defineProperty(this, "result", { value: "data:text/plain;base64,b25l" });
      this.onload?.(new ProgressEvent("load") as ProgressEvent<FileReader>);
    };
  });
  onTestFinished(() => read.mockRestore());
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await turn("대화 A");
  const t = await box();
  fireEvent.change(screen.getByLabelText("첨부할 파일 선택"), { target: { files: [new File(["one"], "자료.txt")] } });
  fireEvent.change(t, { target: { value: "A에 이어서" } });
  fireEvent.click(screen.getByRole("button", { name: "보내기" }));
  fireEvent.click(await item("대화 B"));
  await waitFor(async () => expect((await fake.api.getSnapshot()).cubes[1]!.conversation).toBe(b));
  release();
  expect((await screen.findByRole("alert")).textContent).toBe("보던 대화가 바뀌었어요. 다시 보내 주세요");
  expect((await fake.api.getAiConversation(b)).runs.map((r) => r.task)).toEqual(["대화 B"]);
  expect((await fake.api.getAiConversation(a)).runs.map((r) => r.task)).toEqual(["대화 A"]);
  expect(t.value).toBe("A에 이어서");
});

it("계정이 끊겨도 저장된 대화를 열어 읽고, 새 작업만 안내로 막는다", async () => {
  const fake = fresh();
  const id = await done(fake, "읽을 대화", "읽을 답이에요");
  await fake.api.openAiConversation(1, null);
  await fake.api.disconnectAccount();
  expect((await fake.api.getSnapshot()).account.state).not.toBe("on");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  expect(await screen.findByText("ChatGPT 계정을 연결해 주세요")).toBeTruthy();
  await ready();
  fireEvent.click(await item("읽을 대화"));
  await turn("읽을 대화");
  expect(screen.getByText("읽을 답이에요")).toBeTruthy();
  expect(screen.getByText("ChatGPT 계정을 연결해 주세요")).toBeTruthy(); // 입력칸 자리의 안내
  expect(screen.queryByRole("textbox", { name: /^(이번에 할 일|이어서 시킬 일)$/ })).toBeNull();
  expect((await fake.api.getSnapshot()).cubes[1]!.conversation).toBe(id);
});

it("차례 메타에 프리셋 · 범위 · 시각을 보인다(지금 작업은 기록이 오기 전에도)", async () => {
  const fake = fresh();
  const id = await done(fake, "범위를 볼 요청", "답");
  await fake.api.openAiConversation(1, null);
  await fake.api.openAiConversation(1, id); // 지금 작업 없이 기록만으로 연다
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await turn("범위를 볼 요청");
  expect(document.querySelector(".turn .meta")!.textContent).toMatch(/^웹 앱 개발 · 기획만 · /);
  const ai = {
    id: "n1",
    phase: "run",
    task: "막 시킨 요청",
    name: "프리셋",
    stage: "plan",
    stages: [{ key: "plan", title: "기획", access: "read", skills: [] }],
    flow: [],
  } as unknown as AiRun;
  expect(turns(null, ai, "B")[0]!.meta.range).toBe("기획만");
});

it("다른 큐브 · 프리셋 · 작업 폴더로 이어서 시키면 안내 줄 글을 만든다", () => {
  const last = turns(
    {
      id: "r1",
      runs: [
        {
          id: "r1",
          conversation: "r1",
          slot: 2,
          cube: "C",
          mac4: "0000",
          started: 0,
          name: "버그 고치기",
          task: "요청",
          at: 0,
          phase: "done",
          stages: [],
          attachmentNames: [],
          questions: [],
          workDir: "/a",
        },
      ],
    },
    undefined,
  )[0]!;
  const next = { cube: "B", preset: "버그 고치기", scope: "구현만", workDir: "/a" };
  const day = 3 * 86_400_000;
  expect(staleNote(last, next, day)).toBe(
    "3일 전 대화예요. 이어서 시키면 큐브 B의 지금 프리셋(버그 고치기 · 구현만)으로 돌아요.",
  );
  expect(staleNote(last, { ...next, cube: "C" }, day)).toBeNull();
  expect(staleNote(last, { ...next, cube: "C", workDir: "/b" }, day)).toContain("큐브 C의");
});

it("끝난 작업의 접힌 과정에 걸린 시간이 보인다", async () => {
  const fake = fresh();
  const id = await done(fake, "시간 요청", "답");
  await fake.api.openAiConversation(1, null);
  await fake.api.openAiConversation(1, id);
  const record = {
    id,
    conversation: id,
    slot: 1,
    cube: "B",
    mac4: "0000",
    started: 1000,
    ended: 135_000,
    name: "버그 고치기",
    task: "시간 요청",
    at: 0,
    phase: "done",
    stages: [{ title: "기획", result: "답" }],
    attachmentNames: [],
    questions: [],
    flow: [
      { id: "a", kind: "act", verb: "read", text: "Login.tsx", busy: false },
      { id: "e", kind: "end", text: "답" },
    ],
  } satisfies AiHistoryRecord;
  vi.spyOn(fake.api, "getAiConversation").mockResolvedValue({ id, runs: [record] });
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  expect(await screen.findByText("과정 1개 · 2분 14초")).toBeTruthy();
});

it("읽던 중 큐브의 일이 끝나면 대화를 바꾸지 않고 끝난 작업이 있는 큐브의 대화로 돌아온다", async () => {
  const fake = fresh();
  await done(fake, "끝난 대화", "끝난 답");
  await fake.api.openAiConversation(1, null);
  await fake.api.startAi(1, "도는 대화");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await ready();
  fireEvent.click(await item("끝난 대화"));
  await turn("끝난 대화");
  const open = vi.spyOn(fake.api, "openAiConversation");
  await finish(fake, "도는 답");
  await turn("도는 대화");
  expect(await screen.findByText("도는 답")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "끝난 대화" })).toBeNull();
  expect(open).not.toHaveBeenCalled();
  expect((await fake.api.getSnapshot()).cubes[1]!.ai?.phase).toBe("done");
});

it("항목 메뉴는 Esc로 먼저 닫히고 그다음 Esc가 서랍을 닫는다", async () => {
  const fake = fresh();
  await done(fake, "메뉴 대화", "답");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "대화 목록 열기" }));
  fireEvent.click(await within(drawer()).findByRole("button", { name: "메뉴 대화 메뉴" }));
  expect(within(drawer()).getByRole("menuitem", { name: "삭제" })).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(within(drawer()).queryByRole("menuitem")).toBeNull();
  expect(drawer().getAttribute("data-overlay")).toBe("true");
  fireEvent.click(within(drawer()).getByRole("button", { name: "메뉴 대화 메뉴" }));
  fireEvent.mouseDown(document.body);
  expect(within(drawer()).queryByRole("menuitem")).toBeNull();
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(drawer().getAttribute("data-overlay")).toBeNull());
});

it("지난 대화에서 /btw로 물으면 질문과 답이 그 작업 아래에 보인다", async () => {
  const fake = fresh();
  const id = await done(fake, "지난 요청", "지난 답");
  await fake.api.openAiConversation(1, null);
  await fake.api.openAiConversation(1, id);
  expect((await fake.api.getSnapshot()).cubes[1]!.ai).toBeUndefined();
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  await turn("지난 요청");
  fireEvent.change(await box(), { target: { value: "/btw 무엇을 고쳤어?" } });
  fireEvent.keyDown(await box(), { key: "Enter" });
  expect(await screen.findByText("무엇을 고쳤어?")).toBeTruthy();
  expect(await screen.findByText(/질문에 대한 미리보기 답변이에요/)).toBeTruthy();
});

it("지난 대화의 답을 기다리는 질문은 답이 올 때까지 다시 읽는다", async () => {
  const fake = fresh();
  const id = await done(fake, "기다릴 요청", "답");
  await fake.api.openAiConversation(1, null);
  await fake.api.openAiConversation(1, id);
  const base = await fake.api.getAiConversation(id);
  const q = { id: "q1", stage: base.runs[0]!.stages[0]!.title, question: "아직이야?" };
  const read = vi
    .spyOn(fake.api, "getAiConversation")
    .mockResolvedValueOnce({ id, runs: [{ ...base.runs[0]!, questions: [q] }] })
    .mockResolvedValue({ id, runs: [{ ...base.runs[0]!, questions: [{ ...q, answer: "이제 왔어요" }] }] });
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  expect(await screen.findByText("답변을 기다리는 중이에요.")).toBeTruthy();
  expect(await screen.findByText("이제 왔어요", {}, { timeout: 3000 })).toBeTruthy();
  expect(read.mock.calls.length).toBeGreaterThan(1);
});
