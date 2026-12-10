import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { aiFileOpenable, createRunArchive, type AiHistoryRecord, type AiRun } from "@cubespace/protocol";
import { openableAiFile, resolveAiFile } from "../src/aiFiles";
import { rig, setup } from "./rig";

const OUTSIDE = "작업 폴더 밖의 파일은 열 수 없어요";

// 임시 폴더: root/work(작업 폴더) · root/work2(이름이 겹치는 옆 폴더) · root/secret.md(밖의 파일)
let root: string;
let work: string;
let work2: string;
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "cubespace-aifiles-")));
  work = join(root, "work");
  work2 = join(root, "work2");
  mkdirSync(join(work, "docs"), { recursive: true });
  mkdirSync(work2);
  writeFileSync(join(work, "a.md"), "# 작업 A");
  writeFileSync(join(work, "docs", "b.ts"), "export {};");
  writeFileSync(join(work2, "a.md"), "# 다른 작업");
  writeFileSync(join(root, "secret.md"), "비밀");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const rec = (id: string, workDir?: string) =>
  ({
    id,
    conversation: id,
    slot: 0,
    cube: "A",
    mac4: "A1:00",
    started: 1,
    name: "프리셋",
    task: "일",
    at: 0,
    phase: "done",
    stages: [{ title: "기획", result: "끝" }],
    attachmentNames: [],
    questions: [],
    ...(workDir !== undefined && { workDir }),
  }) as AiHistoryRecord;

function apiWith(records: AiHistoryRecord[]) {
  const archive = createRunArchive();
  for (const r of records) archive.restore(r);
  return setup({ archive }).api;
}

test("작업 폴더 안의 파일은 실경로를 돌려준다", () => {
  expect(resolveAiFile(work, "a.md")).toBe(join(work, "a.md"));
  expect(resolveAiFile(work, "docs/b.ts")).toBe(join(work, "docs", "b.ts"));
  expect(resolveAiFile(work, "docs/../a.md")).toBe(join(work, "a.md"));
});

test("작업 폴더 밖 · 상위 경로 · 절대 경로 · 밖을 가리키는 링크는 거절한다", () => {
  symlinkSync(join(root, "secret.md"), join(work, "link.md"));
  symlinkSync(root, join(work, "up"));
  for (const p of [
    "../secret.md",
    "docs/../../secret.md",
    "../work2/a.md",
    join(root, "secret.md"),
    join(work, "a.md"),
    "link.md",
    "up/secret.md",
    "",
  ])
    expect(() => resolveAiFile(work, p), p).toThrow(OUTSIDE);
  // 안을 가리키는 링크는 연다
  symlinkSync(join(work, "a.md"), join(work, "in.md"));
  expect(resolveAiFile(work, "in.md")).toBe(join(work, "a.md"));
});

test("없는 파일과 폴더 같은 일반 파일이 아닌 대상은 거절한다", () => {
  expect(() => resolveAiFile(work, "none.md")).toThrow("파일을 찾을 수 없어요");
  expect(() => resolveAiFile(work, "docs")).toThrow("파일만 열 수 있어요");
  expect(() => resolveAiFile(work, ".")).toThrow("파일만 열 수 있어요");
});

test("마크다운만 1MB까지 읽는다", async () => {
  writeFileSync(join(work, "b.markdown"), "- 하나");
  writeFileSync(join(work, "big.md"), "x".repeat(1024 * 1024 + 1));
  writeFileSync(join(work, "edge.MD"), "y".repeat(1024 * 1024));
  const api = apiWith([rec("r1", work)]);
  expect(await api.readAiFile("r1", "a.md")).toBe("# 작업 A");
  expect(await api.readAiFile("r1", "b.markdown")).toBe("- 하나");
  expect((await api.readAiFile("r1", "edge.MD")).length).toBe(1024 * 1024);
  await expect(api.readAiFile("r1", "docs/b.ts")).rejects.toThrow("마크다운 파일만 미리 볼 수 있어요");
  await expect(api.readAiFile("r1", "big.md")).rejects.toThrow("1MB가 넘는 파일은 편집기로 열어 주세요");
  await expect(api.readAiFile("r1", "../secret.md")).rejects.toThrow(OUTSIDE);
});

test("기록에 폴더가 없으면 거절한다", async () => {
  const api = apiWith([rec("old"), rec("empty", "")]);
  for (const id of ["old", "empty"]) {
    await expect(api.resolveAiFile(id, "a.md")).rejects.toThrow("이 기록은 파일 위치를 몰라요");
    await expect(api.readAiFile(id, "a.md")).rejects.toThrow("이 기록은 파일 위치를 몰라요");
    await expect(api.existingAiFiles(id, ["a.md"])).rejects.toThrow("이 기록은 파일 위치를 몰라요");
  }
  await expect(api.resolveAiFile("none", "a.md")).rejects.toThrow("작업 기록을 찾을 수 없어요");
});

test("다른 작업 폴더의 같은 이름 파일을 열지 않는다", async () => {
  const api = apiWith([rec("r1", work), rec("r2", work2)]);
  expect(await api.resolveAiFile("r1", "a.md")).toEqual({ path: join(work, "a.md"), reveal: false });
  expect(await api.resolveAiFile("r2", "a.md")).toEqual({ path: join(work2, "a.md"), reveal: false });
  expect(await api.readAiFile("r2", "a.md")).toBe("# 다른 작업");
  // 경로로 옆 작업 폴더를 주장해도 그 작업의 기록 폴더로만 검사한다
  await expect(api.resolveAiFile("r1", "../work2/a.md")).rejects.toThrow(OUTSIDE);
  await expect(api.resolveAiFile("r1", join(work2, "a.md"))).rejects.toThrow(OUTSIDE);
});

test("existingAiFiles는 검사를 통과하는 것만 50개까지 돌려준다", async () => {
  const api = apiWith([rec("r1", work)]);
  expect(await api.existingAiFiles("r1", ["a.md", "none.md", "../secret.md", "docs", "docs/b.ts"])).toEqual([
    "a.md",
    "docs/b.ts",
  ]);
  expect(await api.existingAiFiles("r1", [...Array<string>(50).fill("none.md"), "a.md"])).toEqual([]);
});

test("허용 목록에 없는 형식은 요청 경로와 실경로 모두 보고 거절한다", async () => {
  const names = ["run.lnk", "x.webloc", "a.JS", "evil.cmd", "s.Command", "page.html", "pic.svg", "noext"];
  for (const name of names) writeFileSync(join(work, name), "");
  symlinkSync(join(work, "evil.cmd"), join(work, "ok.txt"));
  for (const p of [...names, "ok.txt"])
    expect(() => openableAiFile(work, p), p).toThrow("이 파일 형식은 여기서 열 수 없어요");
  for (const name of ["plain.txt", "a.ts", "Shot.PNG"]) {
    writeFileSync(join(work, name), "");
    expect(openableAiFile(work, name)).toEqual({ path: join(work, name), reveal: false });
  }
  const api = apiWith([rec("r1", work)]);
  await expect(api.resolveAiFile("r1", "run.lnk")).rejects.toThrow("이 파일 형식은 여기서 열 수 없어요");
});

test("목록이 아닌 paths는 날 글 대신 이유로 거절한다", async () => {
  const api = apiWith([rec("r1", work)]);
  await expect(api.existingAiFiles("r1", "a.md" as never)).rejects.toThrow("경로 목록을 확인해 주세요");
});

test("미리보기는 일반 파일이 아닌 것(FIFO 등)을 열지 않는다", async () => {
  const api = apiWith([rec("r1", work)]);
  await expect(api.readAiFile("r1", "docs")).rejects.toThrow("마크다운 파일만 미리 볼 수 있어요");
  mkdirSync(join(work, "dir.md"));
  await expect(api.readAiFile("r1", "dir.md")).rejects.toThrow("파일만 열 수 있어요");
});

test.skipIf(process.platform === "win32")("실행 권한이 있는 파일은 확장자가 없어도 열지 않는다", () => {
  writeFileSync(join(work, "tool.txt"), "#!/bin/sh\necho hi\n");
  chmodSync(join(work, "tool.txt"), 0o755);
  expect(() => openableAiFile(work, "tool.txt")).toThrow("실행 파일이나 바로가기는 열 수 없어요");
  chmodSync(join(work, "tool.txt"), 0o644);
  expect(openableAiFile(work, "tool.txt")).toEqual({ path: join(work, "tool.txt"), reveal: false });
});

test("Windows가 끝 점 · 공백을 지우고 :$DATA를 받는 이름도 허용 목록으로 가른다", () => {
  for (const p of [
    "evil.cmd.",
    "run.lnk ",
    "docs/evil.cmd. . ",
    "a.cmd::$DATA",
    "a.txt:x",
    "x.PY",
    "s.settingcontent-ms",
    "a.js",
    "a.htm",
    "README",
    "a.md.exe",
    // 인터프리터 · 브라우저가 맡아 실행할 수 있는 형식
    "setup.rb",
    "a.php",
    "q.sql",
    "page.xml",
  ])
    expect(aiFileOpenable(p), p).toBe(false);
  for (const p of ["a.md", "notes.txt", "work/a.md", "pyproject.toml", "a.md. ", "src\\App.TSX", "x.pdf"])
    expect(aiFileOpenable(p), p).toBe(true);
});

test("Office 파일은 열지 않고 폴더에서 보이게 한다(대소문자 · 끝 점도 같게)", async () => {
  for (const name of ["r.docx", "t.XLSX", "s.pptx", "x.DOCX.", "doc.pdf"]) writeFileSync(join(work, name), "");
  const api = apiWith([rec("r1", work)]);
  for (const name of ["r.docx", "t.XLSX", "s.pptx", "x.DOCX.", "doc.pdf"])
    expect(await api.resolveAiFile("r1", name), name).toEqual({ path: join(work, name), reveal: true });
  expect(await api.resolveAiFile("r1", "docs/b.ts")).toEqual({ path: join(work, "docs", "b.ts"), reveal: false });
  // 링크 이름이 글이어도 대상이 Office면 폴더에서 보인다
  symlinkSync(join(work, "r.docx"), join(work, "r.txt"));
  expect(await api.resolveAiFile("r1", "r.txt")).toEqual({ path: join(work, "r.docx"), reveal: true });
});

test("AI가 같은 폴더에서 일하는 동안은 열지 않고 미리보기 · 목록은 그대로 둔다", async () => {
  const archive = createRunArchive();
  for (const r of [rec("r1", work), rec("r2", work2)]) archive.restore(r);
  // 큐브 A · B가 패드 위에 있어 AI 모드로 일할 수 있다
  const { store, api } = await rig({}, { archive });
  const BUSY = "AI가 이 폴더에서 일하는 중이에요. 끝난 뒤 열어 주세요";
  const working = (slot: number, phase: AiRun["phase"], workDir: string) =>
    store.change((s) => {
      const c = s.cubes[slot]!;
      c.mode = "ai";
      c.ai = {
        id: `live${slot}`,
        phase,
        workDir,
        task: "일",
        stages: [],
        flow: [],
        read: [],
        at: 0,
      } as unknown as AiRun;
    });
  // 기록의 큐브(0)든 다른 큐브(1)든, 묻는 중이든, 링크로 같은 폴더를 가리키든 거절한다
  symlinkSync(work, join(root, "alias"));
  for (const [slot, phase, dir] of [
    [0, "run", work],
    [1, "run", work],
    [1, "ask", work],
    [1, "run", join(root, "alias")],
  ] as const) {
    working(slot, phase, dir);
    await expect(api.resolveAiFile("r1", "a.md"), `${slot} ${phase} ${dir}`).rejects.toThrow(BUSY);
    expect(await api.readAiFile("r1", "a.md")).toBe("# 작업 A");
    expect(await api.existingAiFiles("r1", ["a.md"])).toEqual(["a.md"]);
    // 다른 폴더의 기록은 연다
    expect(await api.resolveAiFile("r2", "a.md")).toEqual({ path: join(work2, "a.md"), reveal: false });
    store.change((s) => void delete s.cubes[slot]!.ai);
  }
  working(1, "done", work);
  expect(await api.resolveAiFile("r1", "a.md")).toEqual({ path: join(work, "a.md"), reveal: false });
});
