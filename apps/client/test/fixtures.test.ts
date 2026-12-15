import { aiCell, isAiCell, stageAccess, type Snapshot } from "@cubespace/protocol";
import { expect, test, vi } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES, OK } from "../src/renderer/dev/fixtures";

const scn = (name: string) => FIXTURES[name]!;
const cube = (s: Snapshot, name: string) => s.cubes.find((c) => c.name === name)!;

test("견본은 good · lift · lost · usb · pwr · ask · AI 셋 · empty · pair · three · picker · 계정 셋이고 good이 OK다", () => {
  expect(Object.keys(FIXTURES)).toEqual([
    "good",
    "lift",
    "lost",
    "usb",
    "pwr",
    "ask",
    "aiRun",
    "aiDone",
    "aiFail",
    "aiConv",
    "aiQueue",
    "empty",
    "pair",
    "three",
    "picker",
    "noAccount",
    "noCodex",
    "waitAccount",
    "perm",
    "led",
    "skills",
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
    // AI 작업은 그 큐브의 지금 줄로 시킨 것이고, 과정은 그 프리셋의 범위 · 틀의 권한 그대로다
    if (c.ai) {
      expect(c.settings[c.current]).toEqual({ usage: c.ai.usage, stage: c.ai.stage });
      const u = s.usages.find((y) => y.id === c.ai!.usage)!;
      expect(c.ai.name).toBe(u.name);
      const range = c.ai.stage === "all" ? u.stages : u.stages.filter((y) => y.key === c.ai!.stage);
      expect(c.ai.stages).toEqual(
        range.map((y) => ({
          key: y.key,
          title: y.title,
          access: stageAccess(s.frames, u.frame, y.key),
          skills: y.skills,
          tasks: y.tasks,
        })),
      );
      expect(c.ai.at).toBeLessThan(c.ai.stages.length);
      expect(c.ai.flow.filter((f) => f.kind === "prev").map((f) => f.text)).toEqual(
        c.ai.stages.slice(0, c.ai.at).map((y) => y.title),
      );
      expect(new Set(c.ai.flow.map((f) => f.id)).size).toBe(c.ai.flow.length);
      for (const f of c.ai.flow)
        if (f.kind === "skill") expect(s.skills.find((k) => k.id === f.skill)?.installed).toBe(true);
    }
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
    B: ["u1|plan"],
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
  expect(scn("pair").cubes.map((c) => c.name)).toEqual(["A", "B", "C", "D"]);
  expect(scn("pair").discovered).toHaveLength(2);
  for (const name of [
    "lift",
    "lost",
    "usb",
    "pwr",
    "ask",
    "aiRun",
    "aiDone",
    "aiFail",
    "aiConv",
    "aiQueue",
    "empty",
    "three",
  ])
    expect(scn(name).picker).toBeNull();
});

test("good의 작업 폴더는 견본 폴더이고 AI 작업은 없다", () => {
  expect(OK.settings.prefs.workDir).toBe("/Users/me/cube-space");
  expect(OK.cubes.filter((c) => c.ai)).toEqual([]);
});

test("AI 장면: 쓰기 과정을 열기 전 물음, 흐름이 쌓이는 중, 끝남, 실패는 모두 큐브 B의 것이다", () => {
  const ai = (name: string) => cube(scn(name), "B").ai!;
  for (const name of ["ask", "aiRun", "aiDone", "aiFail"])
    expect(
      scn(name)
        .cubes.filter((c) => c.ai)
        .map((c) => c.name),
    ).toEqual(["B"]);
  expect(ai("ask")).toMatchObject({
    phase: "ask",
    usage: "u3",
    stage: "implement",
    ask: { q: "파일을 고쳐도 될까요?", d: "구현: 로그인 화면에 비밀번호 보기 단추 넣기" },
    flow: [],
  });
  expect(ai("ask").stages.map((x) => x.access)).toEqual(["write"]);
  expect(ai("aiRun")).toMatchObject({ phase: "run", usage: "u1", stage: "all", at: 1 });
  expect(ai("aiRun").flow.map((f) => f.kind)).toEqual(["prev", "say", "act", "act", "say", "act"]);
  expect(
    ai("aiRun")
      .flow.filter((f) => "busy" in f && f.busy)
      .map((f) => f.id),
  ).toEqual(["c3"]);
  expect(ai("aiDone")).toMatchObject({ phase: "done", asked: true, usage: "u3", stage: "implement" });
  expect(ai("aiDone").flow.at(-1)!.kind).toBe("end");
  expect(ai("aiDone").flow.map((f) => (f.kind === "act" ? f.verb : f.kind))).toEqual([
    "say",
    "list",
    "read",
    "say",
    "skill",
    "edit",
    "run",
    "end",
  ]);
  expect(ai("aiFail")).toMatchObject({ phase: "fail", error: "Codex가 꺼졌어요", usage: "u1", stage: "plan" });
  for (const name of ["aiDone", "aiFail"]) expect(ai(name).flow.some((f) => "busy" in f && f.busy)).toBe(false);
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

test("aiConv는 작업 둘로 끝난 대화에 추천이 붙고 기록 7개가 오늘 · 어제로 나뉜다", async () => {
  const s = scn("aiConv");
  const b = cube(s, "B");
  expect(b.ai).toMatchObject({
    phase: "done",
    conversation: "c-main",
    suggestions: ["테스트 더 쓰기", "바뀐 파일 검토하기"],
  });
  expect(b.conversation).toBe("c-main");
  expect(b.queue).toBeUndefined();
  const { api } = createFakeApi(s);
  const { items } = await api.listAiConversations("", 0);
  expect(items).toHaveLength(7);
  expect(items.find((x) => x.id === "c-main")).toMatchObject({ runs: 2, phase: "done" });
  expect((await api.getAiConversation("c-main")).runs).toHaveLength(2);
  const day = (t: number) =>
    Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000);
  expect(items.map((x) => day(x.updated))).toEqual([0, 0, 0, 1, 1, 1, 1]);
});

test("자정 바로 뒤에도 오늘 견본 기록은 지금보다 늦지 않고 오늘 안에 있다", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 0, 2, 0, 0, 30));
  vi.resetModules();
  try {
    const f = await import("../src/renderer/dev/fixtures");
    const now = Date.now();
    const start = new Date(now).setHours(0, 0, 0, 0);
    const today = ["h1", "h2", "run-1"];
    let seen = 0;
    for (const s of Object.values(f.FIXTURES))
      for (const r of f.AI_HISTORY.get(s) ?? []) {
        expect(r.started, r.id).toBeLessThanOrEqual(now);
        if (today.includes(r.id)) {
          expect(r.started, r.id).toBeGreaterThanOrEqual(start);
          seen++;
        }
      }
    expect(seen).toBeGreaterThan(0);
  } finally {
    vi.useRealTimers();
    vi.resetModules();
  }
});

test("aiQueue는 같은 대화가 일하는 중이고 대기열이 한 줄이다", async () => {
  const s = scn("aiQueue");
  const b = cube(s, "B");
  expect(b.ai).toMatchObject({ phase: "run", conversation: "c-main" });
  expect(b.ai!.suggestions).toBeUndefined();
  expect(b.queue).toEqual([{ id: "q1", conversation: "c-main", text: "끝나면 테스트도 돌려 줘" }]);
  expect(b.ai!.flow.filter((f) => "busy" in f && f.busy)).toHaveLength(1);
  const { items } = await createFakeApi(s).api.listAiConversations("", 0);
  expect(items).toHaveLength(7);
  expect(items[0]).toMatchObject({ id: "c-main", phase: "run" });
});
