import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  attachPersist,
  DATA_FILE,
  FW_HISTORY_FILE,
  FW_HISTORY_MAX,
  loadFwHistory,
  saveFwHistory,
} from "../src/persist";
import { createStore } from "../src/store";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-fw-"));
});

const hex = (n: number) => n.toString(16).padStart(16, "0");

describe("펌웨어 폴더 설정 저장", () => {
  it("기본은 빈 글이고, 정한 값이 저장 뒤 다시 읽어도 같다", () => {
    const st = createStore();
    expect(st.get().settings.prefs.firmwareDir).toBe("");
    attachPersist(st, dir);
    st.change((s) => {
      s.settings.prefs.firmwareDir = "/work/fw";
    });
    const st2 = createStore();
    expect(attachPersist(st2, dir)).toBe(true);
    expect(st2.get().settings.prefs.firmwareDir).toBe("/work/fw");
  });

  it("옛 파일(칸 없음)과 글이 아닌 값은 기본(빈 글)으로 읽는다", () => {
    const st = createStore();
    attachPersist(st, dir);
    st.change((s) => {
      s.settings.prefs.dropBind = false;
    });
    const file = join(dir, DATA_FILE);
    const d = JSON.parse(readFileSync(file, "utf8")) as { prefs: Record<string, unknown> };
    delete d.prefs.firmwareDir;
    writeFileSync(file, JSON.stringify(d));
    const old = createStore();
    attachPersist(old, dir);
    expect(old.get().settings.prefs.firmwareDir).toBe("");
    expect(old.get().settings.prefs.dropBind).toBe(false);

    d.prefs.firmwareDir = 7;
    writeFileSync(file, JSON.stringify(d));
    const bad = createStore();
    attachPersist(bad, dir);
    expect(bad.get().settings.prefs.firmwareDir).toBe("");
  });
});

describe("해시 기록 저장", () => {
  it("파일이 없으면 빈 기록", () => {
    expect(loadFwHistory(dir)).toEqual({});
  });

  it("저장한 기록을 그대로 읽는다", () => {
    saveFwHistory(dir, { [hex(1)]: 1000, [hex(2)]: 2000 });
    expect(loadFwHistory(dir)).toEqual({ [hex(1)]: 1000, [hex(2)]: 2000 });
  });

  it("최근(수정 시각이 큰) 50개만 남긴다", () => {
    const h: Record<string, number> = {};
    for (let i = 1; i <= FW_HISTORY_MAX + 5; i++) h[hex(i)] = i;
    saveFwHistory(dir, h);
    const got = loadFwHistory(dir);
    expect(Object.keys(got)).toHaveLength(FW_HISTORY_MAX);
    expect(got[hex(1)]).toBeUndefined();
    expect(got[hex(5)]).toBeUndefined();
    expect(got[hex(6)]).toBe(6);
    expect(got[hex(FW_HISTORY_MAX + 5)]).toBe(FW_HISTORY_MAX + 5);
  });

  it("형식이 틀린 항목은 버리고 나머지는 남기며, 못 읽는 파일은 빈 기록", () => {
    const file = join(dir, FW_HISTORY_FILE);
    writeFileSync(
      file,
      JSON.stringify({ [hex(1)]: 5, ABCDEF0123456789: 6, "12": 7, [hex(2)]: "x", [hex(3)]: Infinity }),
    );
    expect(loadFwHistory(dir)).toEqual({ [hex(1)]: 5 });
    writeFileSync(file, "{not json");
    expect(loadFwHistory(dir)).toEqual({});
    writeFileSync(file, "[1]");
    expect(loadFwHistory(dir)).toEqual({});
  });
});
