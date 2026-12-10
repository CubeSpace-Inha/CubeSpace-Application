import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AiFileChange, CubeSpaceApi } from "@cubespace/protocol";
import { afterEach, expect, it, vi } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { OK } from "../src/renderer/dev/fixtures";
import type { Turn } from "../src/renderer/model/conversation";
import { AiTurn } from "../src/renderer/screens/ai/AiTurn";
import type { ShellApi } from "../src/shell";

afterEach(cleanup);

const turn = (over: Partial<Turn> = {}): Turn => ({
  id: "run-1",
  task: "문서 정리",
  meta: { preset: "버그 고치기", at: 0, cube: "B" },
  workDir: "/work/cube",
  stages: [],
  flow: [],
  files: [],
  questions: [],
  attachments: [],
  phase: "done",
  ...over,
});

function mount(t: Turn, setup: (api: CubeSpaceApi) => void = () => {}) {
  const api = createFakeApi(structuredClone(OK)).api;
  setup(api);
  const shell: ShellApi = {
    pickFolder: () => Promise.resolve(null),
    closeAiWindow: () => {},
    openAiWindow: () => Promise.resolve(),
    openMain: () => Promise.resolve(),
    openAccess: () => Promise.resolve(),
    openLink: vi.fn(() => Promise.resolve(true)),
    openAiFile: vi.fn(() => Promise.resolve()),
    onGo: () => () => {},
  };
  render(
    <AiTurn api={api} shell={shell} turn={t} skills={[]} thinking={false} showCube={false} onLink={shell.openLink} />,
  );
  return { api, shell };
}
const change = (path: string, kind: AiFileChange["kind"] = "update"): AiFileChange => ({ path, kind });

it("고친 파일을 칩으로 보이고 8개 넘으면 접는다", () => {
  const files = Array.from({ length: 10 }, (_, i) =>
    change(`src/f${i}.ts`, i === 0 ? "add" : i === 1 ? "delete" : "update"),
  );
  mount(turn({ files }));
  expect(screen.getByRole("button", { name: "src/f0.ts 새로 씀" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "src/f2.ts 고침" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "src/f1.ts 지움" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole("button", { name: /src\/f8\.ts/ })).toBeNull();
  expect(screen.getByText("외 2개")).toBeTruthy();
});

it("작업 폴더를 모르는 옛 기록의 칩은 보이되 누를 수 없다", () => {
  const old = turn({ files: [change("a.ts")] });
  delete old.workDir;
  mount(old);
  expect((screen.getByRole("button", { name: "a.ts 고침" }) as HTMLButtonElement).disabled).toBe(true);
});

it("답 속 파일 경로도 눌러서 연다", async () => {
  const spy = vi.fn(() => Promise.resolve(["src/a.ts"]));
  const { shell } = mount(
    turn({ answer: "`src/a.ts`와 `없는/파일.ts`를 봤어요. `npm test`는 경로가 아니에요." }),
    (api) => {
      api.existingAiFiles = spy;
    },
  );
  const open = await screen.findByRole("button", { name: "src/a.ts" });
  expect(spy).toHaveBeenCalledWith("run-1", ["src/a.ts", "없는/파일.ts"]);
  expect(screen.queryByRole("button", { name: "없는/파일.ts" })).toBeNull();
  fireEvent.click(open);
  await waitFor(() => expect(shell.openAiFile).toHaveBeenCalledWith("run-1", "src/a.ts"));
});

it("작업 폴더를 모르는 옛 기록은 답 속 경로를 묻지 않고 오류도 없다", async () => {
  const api = createFakeApi(structuredClone(OK)).api;
  const spy = vi.spyOn(api, "existingAiFiles");
  const old = turn({ answer: "`src/a.ts`" });
  delete old.workDir;
  render(
    <AiTurn
      api={api}
      shell={{} as ShellApi}
      turn={old}
      skills={[]}
      thinking={false}
      showCube={false}
      onLink={() => {}}
    />,
  );
  expect(spy).not.toHaveBeenCalled();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("마크다운 칩은 창 안 미리보기를 열고 원문으로 바꿀 수 있다", async () => {
  const { api, shell } = mount(turn({ files: [change("docs/plan.md")] }));
  vi.spyOn(api, "readAiFile").mockResolvedValue("# 계획\n\n**굵게** 쓴다\n");
  fireEvent.click(screen.getByRole("button", { name: "docs/plan.md 고침" }));
  const sheet = await screen.findByRole("dialog", { name: "docs/plan.md 미리보기" });
  expect(sheet.querySelector("h1")?.textContent).toBe("계획");
  expect(shell.openAiFile).not.toHaveBeenCalled();
  const raw = screen.getByRole("button", { name: "원문" });
  fireEvent.click(raw);
  expect(raw.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "보기" }).getAttribute("aria-pressed")).toBe("false");
  expect(sheet.querySelector("pre")?.textContent).toBe("# 계획\n\n**굵게** 쓴다\n");
  fireEvent.click(screen.getByRole("button", { name: "편집기로 열기" }));
  await waitFor(() => expect(shell.openAiFile).toHaveBeenCalledWith("run-1", "docs/plan.md"));
  fireEvent.click(screen.getByRole("button", { name: "미리보기 닫기" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("미리보기는 Esc와 바깥 누름으로 닫히고 Esc는 다른 곳으로 넘어가지 않는다", async () => {
  const { api } = mount(turn({ files: [change("a.md")] }));
  vi.spyOn(api, "readAiFile").mockResolvedValue("글");
  const other = vi.fn();
  document.addEventListener("keydown", other);
  fireEvent.click(screen.getByRole("button", { name: "a.md 고침" }));
  await screen.findByRole("dialog");
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(other).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "a.md 고침" }));
  const sheet = await screen.findByRole("dialog");
  fireEvent.mouseDown(sheet); // 판 안은 닫지 않는다
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.mouseDown(sheet.parentElement!);
  expect(screen.queryByRole("dialog")).toBeNull();
  document.removeEventListener("keydown", other);
});

it("다른 파일은 기본 앱으로 연다", async () => {
  const { shell } = mount(turn({ files: [change("img/logo.png", "add")] }));
  fireEvent.click(screen.getByRole("button", { name: "img/logo.png 새로 씀" }));
  await waitFor(() => expect(shell.openAiFile).toHaveBeenCalledWith("run-1", "img/logo.png"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("열기 실패 이유를 보인다", async () => {
  const { api, shell } = mount(turn({ files: [change("run.lnk"), change("big.md")] }));
  vi.mocked(shell.openAiFile).mockRejectedValue(new Error("실행 파일이나 바로가기는 열 수 없어요"));
  fireEvent.click(screen.getByRole("button", { name: "run.lnk 고침" }));
  expect((await screen.findByRole("alert")).textContent).toBe("실행 파일이나 바로가기는 열 수 없어요");
  vi.spyOn(api, "readAiFile").mockRejectedValue(new Error("1MB가 넘는 파일은 편집기로 열어 주세요"));
  fireEvent.click(screen.getByRole("button", { name: "big.md 고침" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("1MB가 넘는 파일은 편집기로 열어 주세요"));
  expect(screen.queryByRole("dialog")).toBeNull();
});
