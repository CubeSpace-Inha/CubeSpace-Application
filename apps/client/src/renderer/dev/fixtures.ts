import {
  aiCell,
  DEFAULT_FRAMES,
  DEFAULT_PREFS,
  frameInfos,
  PRESET_SAMPLES,
  stagesOf,
  startAi,
  type AiFlow,
  type AiHistoryRecord,
  type AppWindow,
  PIC_CODE,
  type Cube,
  type CubeSetting,
  type LedPic,
  type Skill,
  type Slot,
  type Snapshot,
  type Usage,
  type UsageDraft,
} from "@cubespace/protocol";

// 견본 프리셋: 시안 presets의 다섯(판 · 저장 날짜도 시안)
function preset(id: string, name: string, k: number, version: number, day: number, purpose?: string): Usage {
  const smp = PRESET_SAMPLES[k]!;
  const d: UsageDraft = {
    name,
    purpose: purpose ?? smp.purpose,
    frame: smp.frame,
    priorities: [...smp.priorities],
    flags: [],
    stages: DEFAULT_FRAMES.find((f) => f.id === smp.frame)!.stages.map(({ key, title, access }, i) => ({
      key,
      title,
      access,
      tasks: [...smp.stages[i]!.tasks],
      skills: [...smp.stages[i]!.skills],
    })),
  };
  return { ...d, id, stages: stagesOf(DEFAULT_FRAMES, d), version, savedAt: Date.UTC(2026, 10, day) };
}

const cube = (slot: Slot, mac4: string, icon: string, more: Partial<Cube>): Cube => ({
  slot,
  name: "ABCDEF"[slot]!,
  mac4,
  link: "up",
  battPct: null,
  battLevel: "ok",
  state: "idle",
  mode: "window",
  xy: null,
  window: null,
  icon,
  docked: false,
  charging: false,
  settings: [],
  current: 0,
  effort: 1,
  ...more,
});

// 견본 스킬: 목록 것은 출처 주소가 있고, 내 PC 것은 없다
const skill = (
  id: string,
  name: string,
  source: Skill["source"],
  installed: boolean,
  category?: string,
  purpose?: string,
  title?: string,
): Skill => ({
  id,
  name,
  desc: `${name} 견본 설명`,
  title,
  category,
  purpose,
  source,
  url:
    source === "list"
      ? `https://github.com/anthropics/skills/tree/dbd4588f9e1033efb41dad4bef2f7947c8993d44/skills/${name}`
      : null,
  installed,
  access: "write",
  license: source === "list" ? "Apache-2.0" : null,
  version: source === "list" ? 1 : 0,
});

const win = (id: string, app: string, title: string, owner: string | null = null): AppWindow => ({
  id,
  app,
  title,
  owner,
  status: "linked",
});

// 견본 상태: 시안 app-screens.html의 견본 그대로. 패드 위 A(창) · B(AI) · C(창), 도크 D(충전 중) · E(다 참), 책상 위 F.
// 전환 목록은 core 개발 견본(seed.ts)과 같다. 장치 없이 화면을 그릴 때와 테스트에 쓴다.
export const OK: Snapshot = {
  aiTemplates: [],
  pad: { session: "up", fw: "a1b2c3d4", badSensors: [] },
  notices: [],
  cubes: [
    cube(0, "3F:A1", "code", {
      battPct: 78,
      state: "run",
      xy: [52, 82],
      window: "w1",
      settings: [{ usage: "u3", stage: "implement" }],
    }),
    cube(1, "7C:22", "globe", {
      battPct: 64,
      mode: "ai",
      xy: [150, 30],
      settings: [{ usage: "u1", stage: "plan" }],
    }),
    cube(2, "E0:9B", "book", { battPct: 41, state: "run", xy: [153, 92], window: "w3" }),
    // 도크에 올리면 패드 밖이라 맡은 창은 최소화된 채 기억된다
    cube(3, "41:D8", "star", {
      battPct: 92,
      state: "run",
      window: "w2",
      docked: true,
      charging: true,
      settings: [{ usage: "u2", stage: "all" }],
    }),
    cube(4, "B7:02", "bolt", { battPct: 100, docked: true, settings: [{ usage: "u5", stage: "all" }] }),
    cube(5, "19:5E", "smile", {
      battPct: 12,
      battLevel: "low30",
      mode: "ai",
      settings: [{ usage: "u1", stage: "all" }],
    }),
  ],
  windows: [
    win("w1", "VS Code", "cube-space", "A"),
    { ...win("w2", "Chrome", "부품 주문", "D"), status: "minimized" },
    win("w3", "카카오톡", "캡스톤 3조", "C"),
    win("w4", "Chrome", "발표 연습 영상"),
    win("w5", "PowerPoint", "중간 발표"),
    win("w6", "파일 탐색기", "다운로드"),
    win("w7", "메모장", "할 일"),
    { ...win("w8", "작업 관리자", ""), status: "excluded" },
  ],
  // 시안의 칸: A 왼쪽 절반, AI 모드 B 오른쪽 위 1/4(AI 칸), C 오른쪽 아래 1/4. core처럼 슬롯 차례
  layout: [
    { window: "w1", rect: [0, 0, 0.5, 1] },
    { window: aiCell("7C:22"), rect: [0.5, 0, 1, 0.5] },
    { window: "w3", rect: [0.5, 0.5, 1, 1] },
  ],
  split: null,
  pushLimit: null,
  skills: [
    skill(
      "anthropics-skills-frontend-design",
      "frontend-design",
      "list",
      true,
      "화면 디자인",
      "웹 화면의 레이아웃과 시각 디자인을 설계하고 UI 코드로 구현합니다.",
      "웹 화면 디자인",
    ),
    skill(
      "anthropics-skills-theme-factory",
      "theme-factory",
      "list",
      false,
      "브랜드·테마",
      "슬라이드와 문서에 색상·서체 테마를 적용하거나 새 테마를 만듭니다.",
      "슬라이드·문서 테마 적용",
    ),
    skill(
      "anthropics-skills-brand-guidelines",
      "brand-guidelines",
      "list",
      false,
      "브랜드·테마",
      "Anthropic의 브랜드 색상과 서체를 문서에 적용합니다.",
      "브랜드 색상·서체 적용",
    ),
    skill(
      "pc-my-notes",
      "my-notes",
      "pc",
      true,
      "문서·커뮤니케이션",
      "작업 중 남긴 메모를 정리합니다.",
      "작업 메모 정리",
    ),
  ],
  frames: frameInfos(DEFAULT_FRAMES),
  usages: [
    preset("u1", "웹 앱 개발", 0, 2, 24),
    preset("u2", "강의 슬라이드", 1, 1, 22),
    preset("u3", "버그 고치기", 0, 3, 20, "이미 있는 코드의 버그를 찾아 고치기"),
    preset("u4", "발표 자료", 1, 1, 18, "팀 발표에 쓸 슬라이드 만들기"),
    preset("u5", "API 서버", 0, 2, 15, "Node로 만드는 API 서버 개발"),
  ],
  settings: {
    rules: {
      split2: "pos",
      split3: "big",
      split4: "grid",
      lift: "min",
      stayMm: 10,
      topSkip: true,
      skipApps: [],
      order: "recent",
    },
    prefs: { ...DEFAULT_PREFS, workDir: "/Users/me/cube-space" },
    favs: [],
  },
  monitor: { no: 1, count: 2, work: [0, 0, 1920, 1040] },
  winIssue: null,
  led: { scenes: {}, apps: {} },
  ledSync: [],
  pairing: null,
  picker: null,
  notice: null,
  account: { state: "on", plan: "plus" },
  cloud: { on: true, share: false },
};
for (const u of OK.usages) u.inRotation = OK.cubes.some((c) => c.settings.some((x) => x.usage === u.id));

// good을 복사해 한 가지 상황만 바꾼다
function scene(fn: (s: Snapshot) => void): Snapshot {
  const s = structuredClone(OK);
  fn(s);
  return s;
}
const at = (s: Snapshot, name: string) => s.cubes.find((c) => c.name === name)!;

// AI 창 견본: 큐브 B에 배정된 범위로 시킨 작업(startAi가 프리셋 이름 · 범위의 과정을 채운다). 흐름은 시안 FLOW.dev에서 옮겼다
const AI_TASK = "로그인 화면에 비밀번호 보기 단추 넣기";
function aiJob(s: Snapshot, setting: CubeSetting) {
  const b = at(s, "B");
  b.settings = [setting];
  startAi(s, b, AI_TASK);
  return b.ai!;
}
const say = (id: string, text: string, steps: string[] = []): AiFlow => ({
  id,
  kind: "say",
  text: [text, ...steps.map((x, i) => `${i + 1}. ${x}`)].join("\n"),
});
const act = (id: string, verb: "list" | "read" | "search" | "run" | "edit", text: string, busy = false): AiFlow => ({
  id,
  kind: "act",
  verb,
  text,
  busy,
});

// 기록 견본: 가짜 API가 첫 줄로 읽어 목록에 보이는 지난 대화. 장면마다 그 장면의 스냅샷 객체에 매달아 둔다
export const AI_HISTORY = new WeakMap<Snapshot, AiHistoryRecord[]>();
const HOUR = 3_600_000;
const startOfToday = new Date().setHours(0, 0, 0, 0);
// 오늘 줄은 오늘 0시와 지금 사이(자정 바로 뒤에도 앞날로 넘어가거나 지금보다 늦지 않게), 어제 줄은 어제 안에 둔다
const todayAt = (minutesAgo: number) => Math.min(Date.now(), Math.max(startOfToday, Date.now() - minutesAgo * 60_000));
const yesterdayAt = (hoursBefore: number) => startOfToday - hoursBefore * HOUR;
function record(id: string, conversation: string, started: number, task: string, result: string): AiHistoryRecord {
  return {
    id,
    conversation,
    slot: 1,
    cube: "B",
    mac4: "7C:22",
    started,
    ended: started + 120_000,
    name: "버그 고치기",
    task,
    at: 0,
    phase: "done",
    workDir: "/Users/me/cube-space",
    stages: [{ title: "구현", result }],
    attachmentNames: [],
    questions: [],
  };
}
// 지금 보는 대화(c-main) 말고 기록 목록에 오늘 둘 · 어제 넷이 더 보이게 하는 지난 대화 여섯
function pastRecords(): AiHistoryRecord[] {
  const old = [
    ["h1", todayAt(40), "로그아웃 단추 위치 옮기기"],
    ["h2", todayAt(90), "회원가입 입력 검사 고치기"],
    ["h3", yesterdayAt(2), "설정 화면 다크 모드 맞추기"],
    ["h4", yesterdayAt(5), "알림 목록 빈 화면 문구 넣기"],
    ["h5", yesterdayAt(8), "프로필 사진 올리기 오류 잡기"],
    ["h6", yesterdayAt(11), "결제 내역 날짜 형식 맞추기"],
  ] as const;
  return old.map(([id, at, task]) => record(id, id, at, task, "끝냈어요."));
}
// 지금 보는 대화 c-main의 첫 작업(둘째 작업은 큐브 B의 ai)
const mainFirst = () =>
  record("run-1", "c-main", todayAt(30), "로그인 화면 입력칸 높이 맞추기", "입력칸 높이를 44px로 맞췄어요.");
// 큐브 B가 지금 대화(c-main)의 둘째 작업을 하는 장면의 바탕
function aiConversation(s: Snapshot) {
  const b = aiJob(s, { usage: "u3", stage: "implement" });
  b.id = "run-2";
  b.conversation = "c-main";
  b.asked = true;
  at(s, "B").conversation = "c-main";
  AI_HISTORY.set(s, [mainFirst(), ...pastRecords()]);
  return b;
}

// LED 견본 그림: 켜진 칸 번호 목록으로 한 장을 만든다
const ledFrame = (on: number[], ms = 400) => ({
  ms,
  px: Array.from({ length: 64 }, (_, i) => (on.includes(i) ? 1 : 0)),
});
const ledPic = (palette: string[], frames: LedPic["frames"]): LedPic => ({ loop: true, palette, frames });

// 개발용 미리보기의 ?scn= 견본(없거나 모르는 이름이면 good)
export const FIXTURES: Record<string, Snapshot> = {
  good: OK,
  // C가 살짝 떴다
  lift: scene((s) => void (at(s, "C").state = "lifted")),
  // 책상 위 F의 무선이 끊겼다(배터리는 마지막 값)
  lost: scene((s) => Object.assign(at(s, "F"), { link: "down", downReason: "link" })),
  // 패드가 PC와 끊겼다: 판정 동결. 창과 배정은 그대로다
  usb: scene((s) => {
    s.pad.session = "lost";
    s.notices = [{ code: "padLost" }];
  }),
  // 도크가 충전을 멈췄다
  pwr: scene((s) => {
    for (const n of ["D", "E"]) Object.assign(at(s, n), { docked: true, charging: false });
  }),
  // AI 모드 큐브 B가 버그 고치기 · 구현(쓰기)을 열기 전에 묻고 있다
  ask: scene((s) => {
    const b = aiJob(s, { usage: "u3", stage: "implement" });
    b.phase = "ask";
    b.ask = { q: "파일을 고쳐도 될까요?", d: `구현: ${AI_TASK}` };
  }),
  // B가 웹 앱 개발 · 전체 과정의 둘째(설계)를 하는 중: 기획은 접혔고 찾기가 도는 중이다
  aiRun: scene((s) => {
    const b = aiJob(s, { usage: "u1", stage: "all" });
    b.at = 1;
    b.flow = [
      {
        id: "prev-0",
        kind: "prev",
        text: "기획",
        result: "로그인 화면에 비밀번호 표시 단추를 추가합니다.\n입력값을 유지하면서 표시 상태를 전환합니다.",
      },
      say("m1", "설계 과정을 다음 순서로 진행할게요.", [
        "컴포넌트 구조와 상태 흐름을 정한다",
        "외부 입력이 들어오는 타입 경계를 정한다",
        "새로 쓰는 라이브러리의 최신 사용법을 확인한다",
      ]),
      act("c1", "list", "src/pages"),
      act("c2", "read", "Login.tsx"),
      say("m2", "로그인 화면은 Login.tsx 하나예요. 테스트가 어떻게 짜여 있는지 볼게요."),
      act("c3", "search", "password", true),
    ];
  }),
  // B가 버그 고치기 · 구현(쓰기)을 끝냈다: 스킬을 스스로 불러 읽고 파일을 고쳤다
  aiDone: scene((s) => {
    const b = aiJob(s, { usage: "u3", stage: "implement" });
    b.phase = "done";
    b.asked = true;
    b.read = [{ id: "anthropics-skills-frontend-design", version: 1 }];
    b.flow = [
      say("m1", "구현 과정을 다음 순서로 진행할게요.", [
        "작은 단위로 나눠 하나씩 구현한다",
        "단위마다 테스트를 먼저 쓴다",
        "타입 검사와 린트를 통과시킨다",
      ]),
      act("c1", "list", "src/pages"),
      act("c2", "read", "Login.tsx"),
      say("m2", "로그인 화면은 Login.tsx 하나예요. 테스트가 어떻게 짜여 있는지 볼게요."),
      { id: "c3", kind: "skill", skill: "anthropics-skills-frontend-design", by: "self", busy: false },
      act("c4", "edit", "src/pages/Login.tsx"),
      act("c5", "run", "pnpm test Login"),
      {
        id: "m3",
        kind: "end",
        text: "구현 과정을 끝냈어요.\n- 비밀번호 보기 단추는 입력칸 오른쪽 끝에 둬요.\n- 고칠 파일은 Login.tsx와 Login.test.tsx 둘이에요.\n- 테스트는 지금 있는 것과 같은 모양으로 더해요.",
      },
    ];
  }),
  // B가 웹 앱 개발 · 기획을 하다가 Codex가 꺼져 실패했다
  aiFail: scene((s) => {
    const b = aiJob(s, { usage: "u1", stage: "plan" });
    b.phase = "fail";
    b.error = "Codex가 꺼졌어요";
    b.flow = [
      say("m1", "기획 과정을 다음 순서로 진행할게요.", [
        "요청을 사용자가 보는 동작 한 줄로 정리한다",
        "관련 컴포넌트와 타입 파일을 찾아 경로를 적는다",
        "린트와 테스트 관례를 읽고 근거 파일을 적는다",
      ]),
      act("c1", "list", "src/pages"),
    ];
  }),
  // 끝난 대화: 작업 둘, 둘째 끝에 추천이 붙었다. 기록은 오늘 · 어제 7개
  aiConv: scene((s) => {
    const b = aiConversation(s);
    b.phase = "done";
    b.flow = [
      say("m1", "구현 과정을 다음 순서로 진행할게요.", ["단추를 입력칸 오른쪽 끝에 둔다", "테스트를 더한다"]),
      act("c1", "read", "Login.tsx"),
      act("c2", "edit", "src/pages/Login.tsx"),
      { id: "m2", kind: "end", text: "비밀번호 보기 단추를 넣었어요.\n- Login.tsx 하나만 고쳤어요." },
    ];
    b.suggestions = ["테스트 더 쓰기", "바뀐 파일 검토하기"];
  }),
  // 일하는 중인 대화: 대기열 한 줄
  aiQueue: scene((s) => {
    const b = aiConversation(s);
    b.flow = [
      say("m1", "구현 과정을 다음 순서로 진행할게요.", ["단추를 입력칸 오른쪽 끝에 둔다", "테스트를 더한다"]),
      act("c1", "read", "Login.tsx"),
      act("c2", "edit", "src/pages/Login.tsx", true),
    ];
    at(s, "B").queue = [{ id: "q1", conversation: "c-main", text: "끝나면 테스트도 돌려 줘" }];
  }),
  // 등록한 큐브가 없다
  empty: scene((s) => {
    s.cubes = [];
    s.layout = [];
    for (const w of s.windows) w.owner = null;
  }),
  // 등록 4 · 미등록 2(큐브 자리 여섯 안에서 장치 추가 시안)
  pair: scene((s) => {
    s.discovered = s.cubes.slice(4).map((c) => c.mac4);
    s.cubes = s.cubes.slice(0, 4);
    for (const w of s.windows) if (w.owner && !s.cubes.some((c) => c.name === w.owner)) w.owner = null;
  }),
  // 큐브 A~C만 등록했다
  three: scene((s) => {
    s.discovered = s.cubes.slice(3).map((c) => c.mac4);
    s.cubes = s.cubes.slice(0, 3);
    for (const w of s.windows) if (w.owner && !s.cubes.some((c) => c.name === w.owner)) w.owner = null;
  }),
  // 큐브 A의 창 고르기 목록이 열렸다(고르기 바 미리보기). 후보는 core windowItems 규칙대로이고, 창이 숨지 않게 다음 칸 시각을 멀리 둔다
  picker: scene((s) => {
    const items = s.windows
      .filter((w) => (w.owner === null || w.owner === "A") && (w.status === "linked" || w.status === "minimized"))
      .map((w) => ({ id: w.id, title: w.title || w.app, sub: w.app, app: w.app }));
    s.picker = {
      slot: 0,
      kind: "window",
      items: [...items, { id: "none", title: "묶지 않음", sub: "" }],
      index: 0,
      level: 1,
      until: Number.MAX_SAFE_INTEGER,
    };
  }),
  // ChatGPT 계정: 연결 안 됨 · PC에 Codex 없음 · 로그인 기다림
  noAccount: scene((s) => (s.account = { state: "off", plan: null })),
  noCodex: scene((s) => (s.account = { state: "none", plan: null })),
  waitAccount: scene((s) => (s.account = { state: "wait", plan: null })),
  // Mac: 창 프로그램에 손쉬운 사용 권한이 없다
  perm: scene((s) => (s.winIssue = "access")),
  // LED 화면: 바꾼 그림 셋(한 장 둘 · 두 장 하나), 올림 · 올리는 중 · 못 올림 줄과 앱 그림 하나
  led: scene((s) => {
    const sq = [27, 28, 35, 36];
    s.led.scenes[6] = ledPic(["#3DDC97"], [ledFrame(sq)]);
    s.led.scenes[8] = ledPic(["#FF8A1F"], [ledFrame([...sq, 18, 21, 42, 45])]);
    s.led.scenes[25] = ledPic(
      ["#12B5D6", "#F0457A"],
      [ledFrame([9, 14, 49, 54]), { ms: 400, px: ledFrame([9, 14, 49, 54]).px.map((v) => (v ? 2 : 0)) }],
    );
    s.led.apps["카카오톡"] = ledPic(["#FFD60A"], [ledFrame([18, 19, 20, 21, 26, 29, 34, 37, 43, 44])]);
    s.ledSync = [
      { cubeId: at(s, "A").mac4, scene: 6, state: "ok" },
      { cubeId: at(s, "A").mac4, scene: 8, state: "sending" },
      { cubeId: at(s, "B").mac4, scene: 25, state: "failed", code: PIC_CODE.cut },
    ];
  }),
  // 스킬 아카이브: 용도가 5개를 넘어 왼쪽 메뉴에 더보기가 보인다
  skills: scene((s) => {
    s.skills.push(
      ...["개발 도구", "데이터 분석", "학습·검토", "보안", "테스트", "글쓰기"].map((category, i) =>
        skill(`pc-sample-${i}`, `sample-${i}`, "pc", true, category, `${category} 견본 스킬입니다.`),
      ),
    );
  }),
};
