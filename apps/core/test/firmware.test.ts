import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { FirmwareInfo } from "@cubespace/protocol";
import { createFirmwareWatch, FW_MARK, FW_MAX, FW_POLL_MS, firmwareBin, inspectImage } from "../src/firmware";
import { FW_HISTORY_MAX, loadFwHistory, saveFwHistory } from "../src/persist";

// 큐브 빌드처럼 생긴 이미지: 첫 바이트 0xE9, 0xb0에 해시 8바이트, 뒤에 표식
function image(hash: number, o: { size?: number; first?: number; mark?: boolean } = {}) {
  const b = new Uint8Array(o.size ?? 1024);
  b[0] = o.first ?? 0xe9;
  for (let i = 0; i < 8; i++) b[0xb0 + i] = Math.floor(hash / 256 ** (7 - i)) & 0xff;
  if (o.mark ?? true) b.set(new TextEncoder().encode(FW_MARK), 0x200);
  return b;
}
const hashOf = (b: Uint8Array) => Buffer.from(b.subarray(0xb0, 0xb8)).toString("hex");

describe("inspectImage", () => {
  it("정상 이미지: 해시는 0xb0의 8바이트(16 hex 소문자), sha256은 파일 전체", () => {
    const b = image(7);
    b.set([0xde, 0xad, 0xbe, 0xef, 0x01, 0x23, 0x45, 0x67], 0xb0);
    const r = inspectImage(b);
    expect(r).toEqual({
      ok: true,
      hash: "deadbeef01234567",
      sha256: createHash("sha256").update(b).digest("hex"),
    });
  });

  it("첫 바이트가 0xE9가 아니면 거절", () => {
    expect(inspectImage(image(1, { first: 0x00 }))).toMatchObject({ ok: false, reason: expect.any(String) });
  });

  it("크기: 비었거나 1 310 720바이트를 넘으면 거절, 끝값은 받는다", () => {
    expect(inspectImage(new Uint8Array(0)).ok).toBe(false);
    expect(inspectImage(image(1, { size: FW_MAX + 1 })).ok).toBe(false);
    expect(inspectImage(image(1, { size: FW_MAX })).ok).toBe(true);
    expect(inspectImage(image(1).subarray(0, 0xb8 + 30)).ok).toBe(false); // 표식이 들어갈 자리도 없는 잘린 파일
  });

  it("표식이 없으면 거절(패드 빌드를 잘못 둔 경우)", () => {
    expect(inspectImage(image(1, { mark: false }))).toMatchObject({ ok: false, reason: expect.any(String) });
  });
});

// 가짜 파일 하나: 경로 → { 수정 시각, 내용 }
function fakeFs() {
  const files = new Map<string, { mtimeMs: number; data: Uint8Array }>();
  let reads = 0;
  return {
    files,
    reads: () => reads,
    stat: (p: string) => {
      const f = files.get(p);
      return f ? { mtimeMs: f.mtimeMs, size: f.data.length } : null;
    },
    read: (p: string) => {
      reads++;
      const f = files.get(p);
      if (!f) throw new Error("ENOENT");
      return f.data;
    },
  };
}

describe("빌드 감시", () => {
  const DIR = "/work/fw";
  const BIN = join(DIR, "build", "cube_fw", "cube_fw.ino.bin");

  function watch(history?: Parameters<typeof createFirmwareWatch>[0]["history"]) {
    const fs = fakeFs();
    const seen: (FirmwareInfo | undefined)[] = [];
    const w = createFirmwareWatch({ stat: fs.stat, read: fs.read, onChange: (f) => seen.push(f), history });
    return { fs, seen, w, last: () => seen[seen.length - 1] };
  }

  it("빌드 파일 경로는 <폴더>/build/cube_fw/cube_fw.ino.bin", () => {
    expect(firmwareBin(DIR)).toBe(BIN);
  });

  it("partial build then valid: 쓰는 도중(크기 0 · 잘림)은 올바르지 않음, 다음 폴링에 회복한다", () => {
    const { fs, w, last } = watch();
    w.setDir(DIR);
    fs.files.set(BIN, { mtimeMs: 100, data: new Uint8Array(0) });
    w.poll(0);
    expect(last()).toMatchObject({ dir: DIR, ok: false, reason: expect.any(String) });
    expect(w.image()).toBeNull();

    const good = image(3);
    fs.files.set(BIN, { mtimeMs: 200, data: good.subarray(0, 100) });
    w.poll(FW_POLL_MS);
    expect(last()?.ok).toBe(false);

    fs.files.set(BIN, { mtimeMs: 300, data: good });
    w.poll(2 * FW_POLL_MS);
    expect(last()).toEqual({ dir: DIR, ok: true, hash: hashOf(good), mtime: 300 });
    expect(w.image()).toEqual({
      path: BIN,
      hash: hashOf(good),
      sha256: createHash("sha256").update(good).digest("hex"),
    });
  });

  it("검사에 실패하면 마지막으로 올바랐던 해시 · 시각을 표시용으로 남기고 올리기는 끈다", () => {
    const { fs, w, last } = watch();
    w.setDir(DIR);
    const good = image(4);
    fs.files.set(BIN, { mtimeMs: 100, data: good });
    w.poll(0);
    fs.files.set(BIN, { mtimeMs: 200, data: image(5, { mark: false }) });
    w.poll(FW_POLL_MS);
    expect(last()).toMatchObject({ ok: false, hash: hashOf(good), mtime: 100, reason: expect.any(String) });
    expect(w.image()).toBeNull();
  });

  it("2 s 안의 폴링은 건너뛰고, 수정 시각 · 크기가 같으면 다시 읽지 않는다", () => {
    const { fs, w, seen } = watch();
    w.setDir(DIR);
    fs.files.set(BIN, { mtimeMs: 100, data: image(6) });
    w.poll(0);
    expect(fs.reads()).toBe(1);
    fs.files.set(BIN, { mtimeMs: 150, data: image(7) });
    w.poll(FW_POLL_MS - 1);
    expect(fs.reads()).toBe(1);
    fs.files.set(BIN, { mtimeMs: 100, data: image(6) });
    w.poll(FW_POLL_MS);
    expect(fs.reads()).toBe(1);
    expect(seen).toHaveLength(1); // 바뀐 것이 없으면 알리지 않는다
  });

  it("파일 · 폴더가 없거나 읽기가 던져도 폴링은 던지지 않고 이유를 싣는다", () => {
    const { fs, w, last } = watch();
    w.setDir("/nowhere");
    expect(() => w.poll(0)).not.toThrow();
    expect(last()).toMatchObject({ dir: "/nowhere", ok: false, reason: expect.any(String) });
    const w2 = createFirmwareWatch({
      stat: () => {
        throw new Error("EACCES");
      },
      read: fs.read,
      onChange: () => {},
    });
    w2.setDir(DIR);
    expect(() => w2.poll(0)).not.toThrow();
  });

  it("읽기에 실패하면 수정 시각이 그대로여도 다음 폴링에 다시 읽는다", () => {
    const fs = fakeFs();
    let fail = true;
    const seen: (FirmwareInfo | undefined)[] = [];
    const w = createFirmwareWatch({
      stat: fs.stat,
      read: (p) => {
        if (fail) throw new Error("EBUSY");
        return fs.read(p);
      },
      onChange: (f) => seen.push(f),
    });
    w.setDir(DIR);
    fs.files.set(BIN, { mtimeMs: 100, data: image(2) });
    w.poll(0);
    expect(seen.at(-1)).toMatchObject({ ok: false, reason: expect.any(String) });
    fail = false;
    w.poll(FW_POLL_MS);
    expect(seen.at(-1)).toMatchObject({ ok: true, hash: hashOf(image(2)) });
  });

  it("폴더 경로는 절대 경로만, \\로 시작하는 경로(네트워크)는 보지 않는다", () => {
    for (const bad of ["relative/fw", "\\\\server\\share\\fw", "\\fw"]) {
      let stats = 0;
      const seen: (FirmwareInfo | undefined)[] = [];
      const w = createFirmwareWatch({
        stat: () => (stats++, null),
        read: () => new Uint8Array(0),
        onChange: (f) => seen.push(f),
      });
      w.setDir(bad);
      w.poll(0);
      expect(stats).toBe(0);
      expect(seen.at(-1)).toMatchObject({ dir: bad, ok: false, reason: "폴더 경로가 올바르지 않습니다" });
      expect(w.image()).toBeNull();
    }
  });

  it("폴더를 비우면 firmware를 지우고(undefined), 다른 폴더로 바꾸면 바로 다시 본다", () => {
    const { fs, w, last, seen } = watch();
    w.setDir(DIR);
    fs.files.set(BIN, { mtimeMs: 100, data: image(8) });
    w.poll(0);
    w.setDir("");
    w.poll(1);
    expect(seen.length).toBe(2);
    expect(last()).toBeUndefined();
    const other = "/other";
    fs.files.set(firmwareBin(other), { mtimeMs: 100, data: image(9) });
    w.setDir(other);
    w.poll(2); // 2 s가 지나지 않았어도 폴더를 바꾼 뒤 첫 폴링은 바로 본다
    expect(last()).toMatchObject({ dir: other, ok: true, hash: hashOf(image(9)) });
  });

  it("history keeps 50: 새 해시를 처음 볼 때 그 파일 시각을 기록하고 최근 50개만 남긴다", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "cs-fwwatch-"));
    const { fs, w, last } = watch({ load: () => loadFwHistory(dataDir), save: (h) => saveFwHistory(dataDir, h) });
    w.setDir(DIR);
    for (let i = 0; i <= FW_HISTORY_MAX; i++) {
      fs.files.set(BIN, { mtimeMs: 1000 + i, data: image(i) });
      w.poll(i * FW_POLL_MS);
    }
    // 같은 해시를 나중에 다시 보면 처음 시각을 지킨다
    fs.files.set(BIN, { mtimeMs: 99_999, data: image(5, { size: 2048 }) });
    w.poll(100 * FW_POLL_MS);
    const h = loadFwHistory(dataDir);
    expect(Object.keys(h)).toHaveLength(FW_HISTORY_MAX);
    expect(h["0000000000000000"]).toBeUndefined(); // 가장 오래된 것이 빠졌다
    expect(h["0000000000000005"]).toBe(1005);
    expect(h["0000000000000032"]).toBe(1000 + FW_HISTORY_MAX);
    // 스냅숏에도 같은 최근 50개를 싣는다(메모리 기록도 50개로 자른다)
    expect(last()?.history).toEqual(h);
  });

  it("기록이 있으면 처음 보이는 firmware에도 history를 싣는다", () => {
    const { fs, w, last } = watch({ load: () => ({ "00000000000000aa": 5 }), save: () => {} });
    w.setDir(DIR);
    fs.files.set(BIN, { mtimeMs: 100, data: image(0xbb) });
    w.poll(0);
    expect(last()?.history).toEqual({ "00000000000000aa": 5, "00000000000000bb": 100 });
  });
});
