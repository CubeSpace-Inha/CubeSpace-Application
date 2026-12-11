import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appIconPic,
  compatible,
  DEFAULT_FRAMES,
  parseLibrary,
  windowAppPic,
  type Library,
  type Usage,
} from "@cubespace/protocol";
import originalIcons from "../../../packages/protocol/src/app-icons-v1.json";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import serverLibrary from "../../server/library/library.json";
import { createLibrary, DEFAULT_LIBRARY, LIBRARY_FILE } from "../src/library";
import { createStore } from "../src/store";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-lib-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const SERVER = "https://cloud.example";
const file = () => join(dir, LIBRARY_FILE);
const clone = (): Library => structuredClone(DEFAULT_LIBRARY);
const setup = (url: string | null = SERVER) => {
  const store = createStore();
  const lines: string[] = [];
  const lib = createLibrary({ store, dataDir: dir, url, log: (m) => lines.push(m) });
  return { store, lib, lines };
};
const save = (l: unknown, url: string | null = SERVER) => writeFileSync(file(), JSON.stringify({ url, library: l }));
const withVersion = (l: Library, v: string): Library => ({ ...l, version: v });

const devUsage = (skills: string[] = []): Usage => ({
  id: "u1",
  name: "dev",
  purpose: "",
  frame: "dev",
  priorities: [],
  version: 1,
  savedAt: 0,
  flags: [],
  stages: DEFAULT_FRAMES[0]!.stages.map(({ key, title, access }) => ({
    key,
    title,
    access,
    provider: "codex",
    tasks: [],
    skills: key === "implement" ? skills : [],
  })),
});

describe("기본본", () => {
  it("DEFAULT_LIBRARY는 parseLibrary를 통과한다", () => {
    expect(parseLibrary(DEFAULT_LIBRARY)).toEqual(DEFAULT_LIBRARY);
    expect(DEFAULT_LIBRARY.version).toBe("default");
  });

  // 앱 기본본이 서버가 내는 라이브러리보다 앞서면 모든 설치가 서버 판을 조용히 버린다
  it("서버가 내는 library.json은 기본본과 맞다", () => {
    const server = parseLibrary({ version: "x", ...serverLibrary });
    expect(server).not.toBeNull();
    expect(compatible(DEFAULT_LIBRARY, server!)).toBe(true);
  });

  // 구현 단계는 한 번만 돈다. "단위 하나"만 시키면 설계의 나머지 단위가 영영 구현되지 않는다(비교 실험에서 3회 모두 1/5만 구현)
  it("dev 구현 단계는 설계의 작은 단위를 모두 구현하게 시킨다", () => {
    const server = parseLibrary({ version: "x", ...serverLibrary })!;
    for (const lib of [DEFAULT_LIBRARY, server]) {
      const st = lib.frames.find((f) => f.id === "dev")!.stages.find((s) => s.key === "implement")!;
      const text = [st.role, ...st.dont, ...st.result.flat()].join("\n");
      expect(text).not.toMatch(/단위 하나|이번에 구현한 단위|한 번에 묶어 구현하지/);
      expect(st.role).toMatch(/모두 구현/);
    }
  });
});

describe("저장본", () => {
  it("저장본이 없으면 기본본이다", () => {
    const { lib, store } = setup();
    expect(lib.current()).toEqual(DEFAULT_LIBRARY);
    expect(store.get().frames.map((f) => f.id)).toEqual(["dev", "lecture", "quick"]);
  });

  it("dataDir가 없으면 파일 없이 기본본으로 돈다", () => {
    const lib = createLibrary({ store: createStore(), url: SERVER, log: () => {} });
    expect(lib.current()).toEqual(DEFAULT_LIBRARY);
    expect(lib.offer(withVersion(clone(), "v2"))).toBe(true);
    expect(existsSync(file())).toBe(false);
  });

  it("이전 앱의 13개 목록을 오프라인에서 복원해 철회와 버전을 보존한다", () => {
    const prior = withVersion(clone(), "released");
    prior.skills = prior.skills.filter((s) => s.id.startsWith("anthropics-"));
    prior.skills[0]!.state = "revoked";
    prior.skills[0]!.version = 3;
    expect(prior.skills).toHaveLength(13);
    save(prior);
    const offline = setup(null).lib;
    expect(offline.current()).toEqual(prior);
    const latest = withVersion(clone(), "expanded");
    expect(offline.offer(latest)).toBe(false);
    latest.skills[0] = prior.skills[0]!;
    expect(offline.offer(latest)).toBe(true);
    expect(offline.offer(prior)).toBe(false);
  });

  // when을 모르는 옛 앱이 같은 판 번호로 저장한 파일도 새 앱이 다시 받아 채운다
  it("판 번호가 같아도 내용이 다르면 받고, 같으면 다시 쓰지 않는다", () => {
    const incoming = withVersion(clone(), "v2");
    const old = structuredClone(incoming);
    for (const s of old.skills) delete s.when;
    expect(incoming.skills.some((s) => s.when)).toBe(true);
    save(old);
    const { lib } = setup();
    expect(lib.current().skills.some((s) => s.when)).toBe(false);
    expect(lib.offer(incoming)).toBe(true);
    expect(lib.current().skills.some((s) => s.when)).toBe(true);
    const written = readFileSync(file(), "utf8");
    rmSync(file());
    expect(lib.offer(incoming)).toBe(false);
    expect(existsSync(file())).toBe(false);
    expect(written).toContain("when");
  });

  it("읽을 수 있는 저장본이면 그것을 쓴다", () => {
    const saved = withVersion(clone(), "v2");
    saved.frames[0]!.name = "개발 새 이름";
    save(saved);
    const { lib, store } = setup();
    expect(lib.current()).toEqual(saved);
    expect(store.get().frames[0]!.name).toBe("개발 새 이름");
  });

  it("같은 서버 주소의 저장본은 쓰고, 다른 주소의 저장본은 버리고, 클라우드가 꺼져 있으면 주소와 상관없이 쓴다", () => {
    const saved = withVersion(clone(), "v2");
    save(saved, "http://127.0.0.1:8787");
    expect(setup("http://127.0.0.1:8787").lib.current()).toEqual(saved);
    const other = setup(SERVER);
    expect(other.lib.current()).toEqual(DEFAULT_LIBRARY);
    expect(other.lines).toEqual(["[core] 라이브러리 저장본 버림"]);
    const off = setup(null);
    expect(off.lib.current()).toEqual(saved);
    expect(off.lines).toEqual([]);
  });

  const expectDropped = () => {
    const before = readFileSync(file(), "utf8");
    const { lib, lines } = setup();
    expect(lib.current()).toEqual(DEFAULT_LIBRARY);
    expect(lines).toEqual(["[core] 라이브러리 저장본 버림"]);
    expect(setup(null).lib.current()).toEqual(DEFAULT_LIBRARY); // 꺼져 있어도 검사는 같다
    expect(readFileSync(file(), "utf8")).toBe(before); // 지우지 않는다
  };

  it.each([
    ["모양이 틀린", { version: "v2", frames: "x", skills: [] }],
    [
      "기본본과 맞지 않는",
      (() => {
        const l = withVersion(clone(), "v2");
        l.frames[0]!.stages[0]!.access = "write";
        return l;
      })(),
    ],
  ])("%s 저장본은 버리고 기본본을 쓴다", (_n, bad) => {
    save(bad);
    expectDropped();
  });

  it("주소 없는 옛 모양(라이브러리만) 저장본은 버리고 기본본을 쓴다", () => {
    writeFileSync(file(), JSON.stringify(withVersion(clone(), "v2")));
    expectDropped();
  });

  it("깨진 JSON 저장본도 버리고 기본본을 쓴다", () => {
    writeFileSync(file(), "{");
    const { lib, lines } = setup();
    expect(lib.current()).toEqual(DEFAULT_LIBRARY);
    expect(lines).toEqual(["[core] 라이브러리 저장본 버림"]);
  });
});

describe("offer", () => {
  it("판이 같으면 다시 쓰지 않는다", () => {
    const saved = withVersion(clone(), "v2");
    save(saved);
    utimesSync(file(), 1000, 1000);
    const { lib } = setup();
    expect(lib.offer(saved)).toBe(false);
    expect(statSync(file()).mtimeMs).toBe(1_000_000);
  });

  it("모양이 틀리면 false이다", () => {
    const { lib } = setup();
    expect(lib.offer({ version: "v2" })).toBe(false);
    expect(existsSync(file())).toBe(false);
  });

  const changes: [string, (l: Library) => void][] = [
    ["과정 권한을 바꾼", (l) => (l.frames[0]!.stages[0]!.access = "write")],
    ["틀을 뺀", (l) => l.frames.splice(1, 1)],
    ["과정 차례를 바꾼", (l) => l.frames[0]!.stages.reverse()],
    ["스킬을 뺀", (l) => l.skills.pop()],
    ["틀 판을 내린", (l) => (l.frames[0]!.version = 0)],
    ["크기를 바꾼", (l) => (l.frames[1]!.size = "small")],
  ];
  it.each(changes)("%s 라이브러리는 버린다", (_n, change) => {
    const saved = withVersion(clone(), "v2");
    save(saved);
    const { lib, store, lines } = setup();
    const before = readFileSync(file(), "utf8");
    const frames = store.get().frames;
    const next = withVersion(clone(), "v3");
    change(next);
    // 판 0 · 큰 틀을 작은 틀로 바꾼 것은 모양에서, 나머지는 compatible에서 걸러진다. 어느 쪽이든 false
    expect(lib.offer(next)).toBe(false);
    expect(lib.current()).toEqual(saved);
    expect(store.get().frames).toEqual(frames);
    expect(readFileSync(file(), "utf8")).toBe(before);
    if (!["틀 판을 내린", "크기를 바꾼"].includes(_n)) expect(lines).toContain("[core] 라이브러리 버림: 맞지 않음");
  });

  it("지시문 · 이름 · 과정 제목만 바뀐 라이브러리는 받아 저장하고 프리셋 과정 제목에 반영한다", () => {
    const { lib, store } = setup();
    store.change((s) => void (s.usages = [devUsage()]));
    const heard = vi.fn();
    lib.onChange(heard);
    const next = withVersion(clone(), "v2");
    next.frames[0]!.stages[0]!.title = "계획 세우기";
    next.frames[0]!.stages[0]!.role = "새 지시문";
    expect(lib.offer(next)).toBe(true);
    expect(lib.current()).toEqual(next);
    expect(heard).toHaveBeenCalledWith(next);
    expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({ url: SERVER, library: next });
    if (process.platform !== "win32") expect(statSync(file()).mode & 0o777).toBe(0o600);
    expect(store.get().usages[0]!.stages[0]!.title).toBe("계획 세우기");
  });

  it("구독을 끊으면 알리지 않고 만들 때는 알리지 않는다", () => {
    const { lib } = setup();
    const heard = vi.fn();
    const off = lib.onChange(heard);
    off();
    lib.offer(withVersion(clone(), "v2"));
    expect(heard).not.toHaveBeenCalled();
  });

  it("새 틀과 숨긴 틀이 snapshot.frames에 보인다", () => {
    const { lib, store } = setup();
    const next = withVersion(clone(), "v2");
    next.frames.push({ ...structuredClone(DEFAULT_FRAMES[0]!), id: "extra", name: "새 틀" });
    next.frames.push({ ...structuredClone(DEFAULT_FRAMES[0]!), id: "old", name: "숨김", hidden: true });
    expect(lib.offer(next)).toBe(true);
    const f = store.get().frames;
    expect(f.find((x) => x.id === "extra")).toMatchObject({ name: "새 틀", hidden: false });
    expect(f.find((x) => x.id === "old")).toMatchObject({ hidden: true });
  });
});

describe("철회", () => {
  const revoke = (l: Library) => {
    l.skills[0]!.state = "revoked";
    return l;
  };

  it("철회된 스킬을 단 프리셋에 revoked 표시를 붙인다", () => {
    const { lib, store } = setup();
    const id = DEFAULT_LIBRARY.skills[0]!.id;
    store.change((s) => void (s.usages = [devUsage([id]), { ...devUsage([DEFAULT_LIBRARY.skills[1]!.id]), id: "u2" }]));
    expect(lib.offer(revoke(withVersion(clone(), "v2")))).toBe(true);
    expect(store.get().usages[0]!.flags).toEqual(["revoked"]);
    expect(store.get().usages[1]!.flags).toEqual([]);
  });

  it("이미 revoked면 그대로 둔다", () => {
    const { lib, store } = setup();
    const id = DEFAULT_LIBRARY.skills[0]!.id;
    store.change((s) => void (s.usages = [{ ...devUsage([id]), flags: ["revoked"] }]));
    lib.offer(revoke(withVersion(clone(), "v2")));
    expect(store.get().usages[0]!.flags).toEqual(["revoked"]);
  });

  it("철회된 스킬이 되살아난 라이브러리는 버린다", () => {
    const { lib } = setup();
    expect(lib.offer(revoke(withVersion(clone(), "v2")))).toBe(true);
    expect(lib.offer(withVersion(clone(), "v3"))).toBe(false);
  });

  it("켤 때 저장본의 철회도 프리셋에 반영한다", () => {
    save(revoke(withVersion(clone(), "v2")));
    const store = createStore();
    store.change((s) => void (s.usages = [devUsage([DEFAULT_LIBRARY.skills[0]!.id])]));
    createLibrary({ store, dataDir: dir, url: SERVER, log: () => {} });
    expect(store.get().usages[0]!.flags).toEqual(["revoked"]);
  });
});

it("DB에서 받은 앱 아이콘을 저장해 오프라인에서도 쓰고 잘못된 판은 버린다", () => {
  const { store, lib } = setup();
  const pic = { loop: false, palette: ["#12ABFF"], frames: [{ ms: 100, px: Array(64).fill(1) }] };
  const next = { ...clone(), version: "icons-v1", appIcons: { Chrome: pic } };
  expect(lib.offer(next)).toBe(true);
  expect(store.get().appIconCatalog?.Chrome).toEqual(pic);
  expect(setup(null).store.get().appIconCatalog?.Chrome).toEqual(pic);
  expect(lib.offer({ ...next, version: "bad", appIcons: { Chrome: { ...pic, frames: [] } } })).toBe(false);
  expect(store.get().appIconCatalog?.Chrome).toEqual(pic);
});

it("이전 서버의 기본 아이콘 캐시는 새 번들을 따르고 개인 그림과 서버에서 편집한 그림은 보존한다", () => {
  const prior = Object.fromEntries(
    Object.entries(originalIcons).map(([name, { palette, rows }]) => [
      name,
      {
        loop: false,
        palette,
        frames: [{ ms: 100, px: [...rows.replaceAll(" ", "")].map((c) => (c === "." ? 0 : Number(c))) }],
      },
    ]),
  );
  const updated = Object.keys(prior).filter((name) => JSON.stringify(prior[name]) !== JSON.stringify(appIconPic(name)));
  expect(updated.length).toBeGreaterThan(0);
  save({ ...clone(), version: "rgb-v1", appIcons: prior });
  const { store, lib } = setup(null);
  expect(store.get().appIconCatalog).toBeUndefined();
  for (const name of updated) {
    const window = { app: name };
    expect(windowAppPic({}, window, store.get().appIconCatalog)).toEqual(appIconPic(name));
    expect(windowAppPic(prior, window, store.get().appIconCatalog)).toBe(prior[name]);
  }
  const name = updated[0]!;
  const custom = { ...prior[name]!, loop: true };
  expect(lib.offer({ ...clone(), version: "custom", appIcons: { ...prior, [name]: custom } })).toBe(true);
  expect(setup(null).store.get().appIconCatalog).toEqual({ [name]: custom });
});
