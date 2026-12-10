import { aiFileOpenable, aiFileRevealed } from "@cubespace/protocol";
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, sep, win32 } from "node:path";

// AI 작업이 건드린 파일 열기 · 미리보기. 화면이 준 경로는 믿지 않고 기록의 작업 폴더 기준으로만 검사한다
const OUTSIDE = "작업 폴더 밖의 파일은 열 수 없어요";
const MISSING = "파일을 찾을 수 없어요";
const NOT_FILE = "파일만 열 수 있어요";
const PREVIEW_MAX = 1024 * 1024;
const PREVIEW_EXT = [".md", ".markdown"];
const EXISTING_MAX = 50;

export const BUSY = "AI가 이 폴더에서 일하는 중이에요. 끝난 뒤 열어 주세요";

// 링크로 가리켜도 같은 폴더로 본다. 없는 폴더는 글 그대로 견준다
export function sameDir(a: string, b: string) {
  const real = (p: string) => {
    try {
      return realpathSync(p);
    } catch {
      return p;
    }
  };
  return real(a) === real(b);
}

// 구분자 기준으로 본다: /work는 /work2/x를 품지 않는다. 같은 경로("")도 안으로 친다
function within(root: string, target: string) {
  const rel = relative(root, target);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

// 검사를 통과한 파일의 실경로. 상대 경로만 받고, 링크를 따라간 실경로도 작업 폴더 안의 일반 파일이어야 한다
export function resolveAiFile(workDir: string, path: string): string {
  if (typeof path !== "string" || !path || isAbsolute(path) || win32.isAbsolute(path)) throw new Error(OUTSIDE);
  let root: string;
  try {
    root = realpathSync(workDir);
  } catch {
    throw new Error(MISSING);
  }
  // 없는 파일이어도 ../ 로 밖을 가리키면 "밖"이라고 답한다
  if (!within(root, join(root, path))) throw new Error(OUTSIDE);
  let real: string;
  try {
    real = realpathSync(join(root, path));
  } catch {
    throw new Error(MISSING);
  }
  if (!within(root, real)) throw new Error(OUTSIDE);
  let file: boolean;
  try {
    file = statSync(real).isFile();
  } catch {
    throw new Error(MISSING);
  }
  if (!file) throw new Error(NOT_FILE);
  return real;
}

// OS 기본 앱으로 열 경로. 요청 경로 · 실경로(링크 대상) · OS가 정한 이름 모두 열어도 되는 형식이어야 한다.
// POSIX에서는 실행 권한이 있으면 기본 앱(Terminal 등)이 돌릴 수 있으므로 형식과 상관없이 거절한다.
// 셋 가운데 하나라도 Office면 reveal(열지 않고 폴더에서 보이기)
export function openableAiFile(workDir: string, path: string): { path: string; reveal: boolean } {
  const real = resolveAiFile(workDir, path);
  let mode: number;
  let native: string;
  try {
    mode = statSync(real).mode;
    // JS realpath는 입력의 끝 점 · 공백을 남기므로 OS가 정한 실제 이름도 본다
    native = realpathSync.native(real);
  } catch {
    throw new Error(MISSING);
  }
  const executable = process.platform !== "win32" && (mode & 0o111) !== 0;
  if (executable) throw new Error("실행 파일이나 바로가기는 열 수 없어요");
  const names = [path, real, native];
  if (!names.every(aiFileOpenable)) throw new Error("이 파일 형식은 여기서 열 수 없어요");
  return { path: real, reveal: names.some(aiFileRevealed) };
}

// 미리보기 글. 크기를 먼저 보고 1MB를 넘게는 읽지 않는다
export function readAiFile(workDir: string, path: string): string {
  if (typeof path !== "string" || !PREVIEW_EXT.includes(extname(path).toLowerCase()))
    throw new Error("마크다운 파일만 미리 볼 수 있어요");
  const real = resolveAiFile(workDir, path);
  let fd: number;
  try {
    // 검사 뒤 FIFO 등으로 바뀌어도 열기에서 멈추지 않게 막지 않고 연다(Windows에는 O_NONBLOCK이 없다)
    fd = openSync(real, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    // 날 오류 글에는 절대 경로가 들어 있어 화면에 넘기지 않는다
    throw new Error(code === "ENOENT" || code === "ENOTDIR" ? MISSING : "파일을 읽지 못했어요", { cause: e });
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error(NOT_FILE);
    const size = stat.size;
    if (size > PREVIEW_MAX) throw new Error("1MB가 넘는 파일은 편집기로 열어 주세요");
    const buf = Buffer.alloc(size);
    return buf.toString("utf8", 0, readSync(fd, buf, 0, size, 0));
  } finally {
    closeSync(fd);
  }
}

// 답 속 경로 가운데 열 수 있는 것만. 한 번에 50개까지만 본다
export function existingAiFiles(workDir: string, paths: string[]): string[] {
  if (!Array.isArray(paths)) throw new Error("경로 목록을 확인해 주세요");
  return paths.slice(0, EXISTING_MAX).filter((p) => {
    try {
      resolveAiFile(workDir, p);
      return true;
    } catch {
      return false;
    }
  });
}
