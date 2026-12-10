import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, realpathSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ATTACHMENT_COUNT } from "@cubespace/protocol";

export const FILE_MANIFEST = ".cubespace-files-v1";

export function attachmentRoots(dataDir: string) {
  if (!lstatSync(dataDir).isDirectory()) throw new Error("첨부를 보관할 폴더를 확인해 주세요.");
  const canonical = realpathSync(dataDir);
  const owner = createHash("sha256").update(canonical).digest("hex");
  return { app: join(canonical, "ai"), temp: join(realpathSync(tmpdir()), "cubespace-files-" + owner), owner };
}

export function ownedFolder(path: string, privateMode: boolean) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  return (
    stat?.isDirectory() &&
    realpathSync(path) === path &&
    (!process.getuid || (stat.uid === process.getuid() && (stat.mode & (privateMode ? 0o077 : 0o022)) === 0))
  );
}

function exited(pid: number) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ESRCH";
  }
}

function reclaim(dir: string, owner: string) {
  if (!ownedFolder(dir, true)) return;
  const marker = join(dir, FILE_MANIFEST);
  const stat = lstatSync(marker, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size > 2048) return;
  const manifest = JSON.parse(readFileSync(marker, "utf8")) as { owner?: unknown; names?: unknown };
  if (manifest?.owner !== owner || !Array.isArray(manifest.names) || manifest.names.length > ATTACHMENT_COUNT) return;
  const expected = new Set<string>();
  for (const name of manifest.names) {
    if (typeof name !== "string" || !/^[1-9]\d?(?:\.[a-z0-9]{1,16})?$/i.test(name)) return;
    expected.add(name);
  }
  const entries = readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== FILE_MANIFEST);
  if (!entries.every((e) => e.isFile() && expected.has(e.name))) return;
  // 표식에 기록된 파일만 지운다. 정리 도중 다른 파일이 생겨도 rmdir는 비어 있지 않은 폴더를 남긴다.
  for (const e of entries) unlinkSync(join(dir, e.name));
  unlinkSync(marker);
  rmdirSync(dir);
}

export function recoverAiFiles(dataDir: string) {
  try {
    const roots = attachmentRoots(dataDir);
    for (const root of [roots.app, roots.temp]) {
      if (!ownedFolder(root, root === roots.temp)) continue;
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        const match = /^attachments-([1-9]\d{0,9})-[a-z0-9]{6}$/i.exec(entry.name);
        if (!entry.isDirectory() || !match || !exited(Number(match[1]))) continue;
        try {
          reclaim(join(root, entry.name), roots.owner);
        } catch {
          // 깨졌거나 소유권을 확인할 수 없는 사본은 보존한다.
        }
      }
    }
  } catch {
    // 처음 켰을 때는 데이터 폴더도 아직 없을 수 있다.
  }
}
