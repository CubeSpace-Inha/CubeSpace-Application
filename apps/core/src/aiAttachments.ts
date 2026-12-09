import { lstatSync, mkdirSync, mkdtempSync, realpathSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { attachmentRoots, FILE_MANIFEST, ownedFolder } from "./aiFileRecovery";
import { extname, isAbsolute, join, relative, sep } from "node:path";
import type { AiAttachment } from "@cubespace/protocol";

function contains(parent: string, child: string) {
  const path = relative(parent, child);
  return path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path);
}

export function prepareAiFiles(dataDir: string, workDir: string, files: AiAttachment[]) {
  // 작업 폴더가 앱 데이터까지 포함하면 시스템 임시 폴더를 쓴다. 첨부 실행에서는 임시 폴더 쓰기 권한도 끈다.
  const work = realpathSync(workDir);
  const workspace = lstatSync(work);
  const roots = attachmentRoots(dataDir);
  const root = contains(work, roots.app) ? roots.temp : roots.app;
  if (contains(work, root)) throw new Error("첨부 사본을 분리할 수 있도록 작업 폴더를 좁혀 주세요.");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (!ownedFolder(root, root === roots.temp)) throw new Error("첨부를 보관할 폴더를 확인해 주세요.");
  const dir = mkdtempSync(join(root, `attachments-${process.pid}-`));
  const owner = lstatSync(dir);
  const intact = () => {
    const actual = lstatSync(dir, { throwIfNoEntry: false });
    return actual?.isDirectory() && actual.dev === owner.dev && actual.ino === owner.ino && realpathSync(dir) === dir;
  };
  function remove() {
    try {
      if (!intact()) return;
      rmSync(dir, { recursive: true, force: true });
      if (root === roots.temp && ownedFolder(root, true)) rmdirSync(root);
    } catch {
      // 다른 작업이 쓰는 임시 폴더는 남긴다. 사본 정리가 실패하면 다음 시작 때 표식을 확인한다.
    }
  }
  try {
    if (!intact()) throw new Error("첨부를 보관할 폴더가 바뀌었어요.");
    const names = files.map((file, i) => {
      const suffix = extname(file.name);
      return String(i + 1) + (/^\.[a-z0-9]{1,16}$/i.test(suffix) ? suffix : "");
    });
    writeFileSync(join(dir, FILE_MANIFEST), JSON.stringify({ owner: roots.owner, names }), { flag: "wx", mode: 0o600 });
    const copies = files.map((file, i) => {
      const path = join(dir, names[i]!);
      writeFileSync(path, Buffer.from(file.base64, "base64"), { flag: "wx", mode: 0o400 });
      const { dev, ino } = lstatSync(path);
      return { name: file.name, path, dev, ino };
    });
    function manifest() {
      const actual = lstatSync(work, { throwIfNoEntry: false });
      if (
        !actual?.isDirectory() ||
        actual.ino !== workspace.ino ||
        actual.dev !== workspace.dev ||
        realpathSync(work) !== work
      )
        throw new Error("작업 폴더가 바뀌었어요. 다시 골라 주세요.");
      if (!intact()) throw new Error("첨부를 보관한 폴더가 바뀌었어요.");
      return copies.map(({ name, path, dev, ino }) => {
        const current = lstatSync(path, { throwIfNoEntry: false });
        if (!current?.isFile() || current.dev !== dev || current.ino !== ino) {
          throw new Error("첨부 사본이 바뀌었어요. 파일을 다시 첨부해 주세요.");
        }
        return { name, path };
      });
    }
    return { manifest, remove, workDir: work };
  } catch (error) {
    remove();
    throw error;
  }
}

export function attachmentInput(files?: PreparedAiFiles) {
  return files ? [{ type: "text", text: `첨부 파일의 읽기 전용 사본:\n${JSON.stringify(files.manifest())}` }] : [];
}

export type PreparedAiFiles = ReturnType<typeof prepareAiFiles>;
