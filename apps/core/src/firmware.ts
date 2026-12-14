import { createHash } from "node:crypto";
import { isAbsolute, join } from "node:path";
import type { FirmwareInfo } from "@cubespace/protocol";
import { recentFwHistory, type FwHistory } from "./persist";

// 큐브 펌웨어 빌드 감시. 설정의 펌웨어 저장소 폴더(사용자가 적은 값이라 믿지 않는다: 읽기만 하고 아무것도 실행하지 않는다)
// 아래 빌드 파일을 2 s마다 수정 시각 · 크기로 보고, 바뀌면 읽어 검사한다. 해시는 큐브가 V 줄로 알리는 것과 같은 값이다

export const FW_POLL_MS = 2000;
export const FW_MAX = 1_310_720; // 큐브 OTA 칸 크기
export const FW_MARK = "CUBESPACE_CUBE_OTA_V1"; // 큐브 빌드에만 든 표식(패드 빌드를 잘못 올리지 않게)
const HASH_AT = 0xb0; // esp_app_desc_t.app_elf_sha256 앞 8바이트

export const firmwareBin = (dir: string) => join(dir, "build", "cube_fw", "cube_fw.ino.bin");

// 올릴 수 있는 빌드: pad-usb가 path를 다시 읽어 sha256이 같을 때만 올린다
export type FirmwareImage = { path: string; hash: string; sha256: string };

const hasMark = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.byteLength).includes(FW_MARK, 0, "latin1");

export function inspectImage(
  bytes: Uint8Array,
): { ok: true; hash: string; sha256: string } | { ok: false; reason: string } {
  if (bytes.length < 1 || bytes.length > FW_MAX) return { ok: false, reason: "파일 크기가 맞지 않습니다" };
  if (bytes[0] !== 0xe9) return { ok: false, reason: "ESP32 펌웨어 파일이 아닙니다" };
  if (bytes.length < HASH_AT + 8 || !hasMark(bytes)) return { ok: false, reason: "큐브 펌웨어 표식이 없습니다" };
  return {
    ok: true,
    hash: Buffer.from(bytes.subarray(HASH_AT, HASH_AT + 8)).toString("hex"),
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

// poll은 자주 불러도 된다(FW_POLL_MS마다 한 번만 본다). 폴더를 바꾸면 다음 poll이 바로 본다.
// onChange는 Snapshot.firmware가 바뀔 때만 부른다(폴더를 비우면 undefined). 검사에 실패해도 마지막으로 올바랐던
// 해시 · 시각은 표시용으로 남기고 image()는 null(올리기를 끈다). history = 해시 → 처음 본 파일 시각(persist.ts)
export function createFirmwareWatch(o: {
  stat(path: string): { mtimeMs: number; size: number } | null;
  read(path: string): Uint8Array;
  onChange(f: FirmwareInfo | undefined): void;
  history?: { load(): FwHistory; save(h: FwHistory): void };
}) {
  let dir = "";
  let due = -Infinity; // 다음에 볼 시각
  let seen: { mtimeMs: number; size: number } | null | undefined; // 마지막으로 본 파일. undefined = 아직 안 봄
  let good: { hash: string; mtime: number; path: string; sha256: string } | undefined; // 마지막으로 올바랐던 빌드
  let ok = false;
  let shown: string | undefined = JSON.stringify(undefined);
  let history: FwHistory | undefined;

  function show(f: FirmwareInfo | undefined) {
    const key = JSON.stringify(f);
    if (key === shown) return;
    shown = key;
    o.onChange(f);
  }

  function info(reason?: string): FirmwareInfo {
    const last = good && { hash: good.hash, mtime: good.mtime };
    if (o.history) history ??= recentFwHistory(o.history.load());
    const more = { ...last, ...(history && { history: { ...history } }) };
    return reason === undefined ? { dir, ok: true, ...more } : { dir, ok: false, ...more, reason };
  }

  // 새 해시를 처음 볼 때 그 파일 시각을 남긴다(최근 FW_HISTORY_MAX개, 디스크와 같게)
  function remember(hash: string, mtime: number) {
    if (!o.history) return;
    history ??= recentFwHistory(o.history.load());
    if (hash in history) return;
    history = recentFwHistory({ ...history, [hash]: mtime });
    o.history.save(history);
  }

  function check() {
    // 사용자가 적은 경로: 절대 경로만, \\로 시작하는 경로(Windows 네트워크 경로)는 건드리지 않는다
    if (!isAbsolute(dir) || dir.startsWith("\\")) return show(info("폴더 경로가 올바르지 않습니다"));
    const path = firmwareBin(dir);
    let st: { mtimeMs: number; size: number } | null;
    try {
      st = o.stat(path);
    } catch {
      st = null;
    }
    if (seen !== undefined && st?.mtimeMs === seen?.mtimeMs && st?.size === seen?.size) return;
    seen = st;
    ok = false;
    if (!st) return show(info("빌드 파일이 없습니다"));
    if (st.size < 1 || st.size > FW_MAX) return show(info("파일 크기가 맞지 않습니다")); // 큰 파일은 읽지 않는다
    let bytes: Uint8Array;
    try {
      bytes = o.read(path);
    } catch {
      seen = undefined; // 수정 시각이 그대로여도 다음 폴링에 다시 읽는다
      return show(info("빌드 파일을 읽을 수 없습니다"));
    }
    const r = inspectImage(bytes);
    if (!r.ok) return show(info(r.reason));
    good = { hash: r.hash, mtime: st.mtimeMs, path, sha256: r.sha256 };
    ok = true;
    remember(r.hash, st.mtimeMs);
    show(info());
  }

  return {
    setDir(next: string) {
      if (next === dir) return;
      dir = next;
      due = -Infinity;
      seen = undefined;
      good = undefined;
      ok = false;
    },
    poll(nowMs: number) {
      if (nowMs < due) return;
      due = nowMs + FW_POLL_MS;
      if (!dir) return show(undefined);
      check();
    },
    image: (): FirmwareImage | null => (ok && good ? { path: good.path, hash: good.hash, sha256: good.sha256 } : null),
  };
}
