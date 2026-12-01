import { aiCell, isAiCell, type Snapshot } from "@cubespace/protocol";
import { expect, test } from "vitest";
import { FIXTURES, OK } from "../src/renderer/dev/fixtures";

const scn = (name: string) => FIXTURES[name]!;
const cube = (s: Snapshot, name: string) => s.cubes.find((c) => c.name === name)!;

test("견본은 good · lift · lost · usb · pwr · ask · empty · three · picker · 계정 셋이고 good이 OK다", () => {
  expect(Object.keys(FIXTURES)).toEqual([
    "good",
    "lift",
    "lost",
    "usb",
    "pwr",
    "ask",
    "empty",
    "three",
    "picker",
    "noAccount",
    "noCodex",
    "waitAccount",
  ]);
  expect(FIXTURES.good).toBe(OK);
});

// 견본이 서로 맞물리는지: 가리키는 id · 이름이 실제로 있어야 한다.
test.each(Object.entries(FIXTURES))("견본 %s의 참조가 모두 있다", (_, s) => {
  const windows = new Set(s.windows.map((w) => w.id));
  const slots = new Set(s.cubes.map((c) => c.slot));

  for (const c of s.cubes) {
    if (c.window) expect(s.windows.find((w) => w.id === c.window)?.owner).toBe(c.name);
    expect(c.link === "down").toBe(c.downReason !== undefined);
    for (const x of c.settings) {
      const u = s.usages.find((y) => y.id === x.usage);
      expect(u).toBeDefined();
      if (x.stage !== "all") expect(u!.stages.map((y) => y.key)).toContain(x.stage);
    }
    expect(c.current).toBeLessThan(Math.max(1, c.settings.length));
  }
  for (const w of s.windows) if (w.owner) expect(cube(s, w.owner)?.window).toBe(w.id);
  // 창 열쇠는 창 목록에, ai: 열쇠는 패드 위 AI 모드 큐브에 있다
  for (const p of s.layout) {
    if (!isAiCell(p.window)) expect(windows).toContain(p.window);
    else expect(s.cubes.find((c) => aiCell(c.mac4) === p.window)).toMatchObject({ mode: "ai", xy: expect.any(Array) });
  }
  if (s.picker) expect(slots).toContain(s.picker.slot);
  expect(slots.size).toBe(s.cubes.length);
});

test("good은 시안의 견본이다: 패드 위 A · B · C, 도크 D · E, 책상 위 F", () => {
  const s = scn("good");
  expect(s.pad.session).toBe("up");
  expect(s.cubes.map((c) => [c.name, c.mode, c.xy !== null, c.docked, c.charging, c.battPct, c.link])).toEqual([
    ["A", "window", true, false, false, 78, "up"],
    ["B", "ai", true, false, false, 64, "up"],
    ["C", "window", true, false, false, 41, "up"],
    ["D", "window", false, true, true, 92, "up"],
    ["E", "window", false, true, false, 100, "up"],
    ["F", "ai", false, false, false, 12, "up"],
  ]);
  expect(s.windows.map((w) => [w.id, w.app, w.title, w.owner])).toEqual([
    ["w1", "VS Code", "cube-space", "A"],
    ["w2", "Chrome", "부품 주문", "D"],
    ["w3", "카카오톡", "캡스톤 3조", "C"],
    ["w4", "Chrome", "발표 연습 영상", null],
    ["w5", "PowerPoint", "중간 발표", null],
    ["w6", "파일 탐색기", "다운로드", null],
    ["w7", "메모장", "할 일", null],
    ["w8", "작업 관리자", "", null],
  ]);
  expect(s.windows.find((w) => w.id === "w8")!.status).toBe("excluded");
  // 시안의 칸: A 왼쪽 절반, AI 모드 B 오른쪽 위, C 오른쪽 아래(배치 줄은 슬롯 차례)
  expect(s.layout).toEqual([
    { window: "w1", rect: [0, 0, 0.5, 1] },
    { window: "ai:7C:22", rect: [0.5, 0, 1, 0.5] },
    { window: "w3", rect: [0.5, 0.5, 1, 1] },
  ]);
  expect(s.monitor).toEqual({ no: 1, count: 2, work: [0, 0, 1920, 1040] });
  expect(s.usages.map((u) => u.name)).toEqual(["웹 앱 개발", "강의 슬라이드", "버그 고치기", "발표 자료", "API 서버"]);
  // 전환 목록은 core 개발 견본과 같다(발표 자료는 어디에도 담지 않는다)
  expect(Object.fromEntries(s.cubes.map((c) => [c.name, c.settings.map((x) => `${x.usage}|${x.stage}`)]))).toEqual({
    A: ["u3|implement"],
    B: ["u1|plan", "u3|implement"],
    C: [],
    D: ["u2|all"],
    E: ["u5|all"],
    F: ["u1|all"],
  });
});

test("상황 견본은 good에서 그 상황만 다르다", () => {
  expect(cube(scn("lift"), "C").state).toBe("lifted");
  expect(cube(scn("lost"), "F")).toMatchObject({ link: "down", downReason: "link", battPct: 12 });
  expect(scn("usb").pad.session).toBe("lost");
  expect(scn("usb").notices).toEqual([{ code: "padLost" }]);
  expect(["D", "E"].map((n) => [cube(scn("pwr"), n).docked, cube(scn("pwr"), n).charging])).toEqual([
    [true, false],
    [true, false],
  ]);
  expect(scn("empty").cubes).toEqual([]);
  expect(scn("three").cubes.map((c) => c.name)).toEqual(["A", "B", "C"]);
  for (const name of ["lift", "lost", "usb", "pwr", "ask", "empty", "three"]) expect(scn(name).picker).toBeNull();
});

test("good의 계정은 plus로 연결됨, 계정 견본은 그 상태만 다르다", () => {
  expect(scn("good").account).toEqual({ state: "on", plan: "plus" });
  expect(scn("noAccount").account).toEqual({ state: "off", plan: null });
  expect(scn("noCodex").account).toEqual({ state: "none", plan: null });
  expect(scn("waitAccount").account).toEqual({ state: "wait", plan: null });
  for (const name of ["noAccount", "noCodex", "waitAccount"]) expect({ ...scn(name), account: OK.account }).toEqual(OK);
});

test("picker는 good에 큐브 A의 창 고르기 목록이 열린 것이다", () => {
  const p = scn("picker").picker!;
  expect(p).toMatchObject({ slot: 0, kind: "window", index: 0 });
  expect(p.items.map((i) => i.id)).toEqual(["w1", "w4", "w5", "w6", "w7", "none"]);
  expect(p.items[0]).toEqual({ id: "w1", title: "cube-space", sub: "VS Code", app: "VS Code" });
});
