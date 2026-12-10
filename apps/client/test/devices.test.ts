import type { AiRun, Cube, Snapshot } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { BATT_WARN, cubeView, verdict } from "../src/renderer/model/devices";

const at = (s: Snapshot, n: string): Cube => s.cubes.find((c) => c.name === n)!;
const view = (scn: string, n: string) => cubeView(FIXTURES[scn]!, at(FIXTURES[scn]!, n));
// 시험에 필요한 칸만 바꾼 AI 작업
const job = (more: Partial<AiRun>): AiRun => ({
  phase: "run",
  task: "t",
  step: 0,
  usage: "u1",
  stage: "plan",
  name: "웹 앱 개발",
  frame: "dev",
  frameVersion: 1,
  stages: [],
  at: 0,
  flow: [],
  workDir: "/w",
  read: [],
  ...more,
});
const scene = (fn: (s: Snapshot) => void) => {
  const s = structuredClone(FIXTURES.good!);
  fn(s);
  return s;
};

it("배터리 경고 기준은 30%다", () => expect(BATT_WARN).toBe(30));

it.each([
  ["good", "A", "pad", "ok", "패드 위"],
  ["good", "D", "dock", "chg", "충전 중"],
  ["good", "E", "dock", "chg", "충전 끝"],
  ["good", "F", "desk", "ok", "책상 위"],
  ["lift", "C", "pad", "lift", "살짝 뜸"],
  ["lost", "F", "desk", "lost", "연결 끊김"],
  ["usb", "A", "pad", "unk", "알 수 없음"],
  ["usb", "D", "dock", "unk", "알 수 없음"],
  ["pwr", "D", "dock", "hold", "충전 멈춤"],
  ["pwr", "E", "dock", "chg", "충전 끝"], // 다 찬 큐브는 충전 끝
])("%s의 큐브 %s", (scn, n, place, kind, text) => {
  expect(view(scn, n)).toMatchObject({ place, kind, text });
});

it("무선이 끊긴 큐브는 충전 중이었어도 연결 끊김이다", () => {
  const s = scene((x) => Object.assign(at(x, "D"), { link: "down", downReason: "link" }));
  expect(cubeView(s, at(s, "D"))).toMatchObject({ place: "desk", kind: "lost", text: "연결 끊김" });
});

// 실물 큐브는 도크에 올리면 바로 잠들고 120초 쉬어도 잠들어 무선이 꺼진다. 끊긴 이유(downReason)로 가려 보인다
it.each([
  ["dock", "D", { battPct: 60 }, "dock", "chg", "충전 중"],
  ["dock", "E", { battPct: 100 }, "dock", "chg", "충전 끝"],
  ["sleep", "F", {}, "desk", "unk", "잠듦"],
  ["lowVolt", "F", {}, "desk", "lost", "배터리 없음"],
] as const)("끊긴 이유가 %s인 큐브 %s", (downReason, n, more, place, kind, text) => {
  const s = scene((x) => Object.assign(at(x, n), { link: "down", downReason, ...more }));
  expect(cubeView(s, at(s, n))).toMatchObject({ place, kind, text });
});

it("도크에서 잠든 큐브와 쉬다 잠든 큐브는 문제가 아니다", () => {
  const s = scene((x) => {
    Object.assign(at(x, "D"), { link: "down", downReason: "dock" });
    Object.assign(at(x, "F"), { link: "down", downReason: "sleep" });
  });
  expect(verdict(s)).toMatchObject({
    level: "ok",
    title: "패드와 큐브 5개가 연결됐어요",
    body: "패드 위에 3개, 도크에 2개, 책상 위에 1개 있어요. 큐브 F는 잠들어 있어요. 집으면 깨어나요.",
  });
});

it("배터리가 다 된 큐브는 연결 끊김과 따로 알린다", () => {
  const s = scene((x) => Object.assign(at(x, "F"), { link: "down", downReason: "lowVolt" }));
  expect(verdict(s)).toMatchObject({
    level: "bad",
    title: "큐브 F의 배터리가 다 됐어요",
    body: "도크에 올리면 충전돼요. 맡고 있던 창은 그대로 두고 배정만 풀었어요.",
  });
});

it.each([
  ["empty", "warn", "등록한 큐브가 없어요", "설정에서 큐브를 등록해 주세요."],
  ["usb", "bad", "패드가 PC와 연결돼 있지 않아요", "USB 선을 확인해 주세요. 창은 마지막 배치 그대로 멈춰 있어요."],
  ["lost", "bad", "큐브 F와 연결이 끊겼어요", "마지막 배터리가 12%였어요. 도크에 올리면 충전되면서 다시 연결돼요."],
  ["pwr", "warn", "도크가 충전을 멈췄어요", "큐브 D가 도크에 있는데 충전되지 않아요. 도크 어댑터를 확인해 주세요."],
  ["lift", "warn", "큐브 C가 살짝 떴어요", "3초 안에 다시 닿으면 카카오톡 창이 그대로 있어요."],
  ["good", "ok", "패드와 큐브 6개 모두 연결됐어요", "패드 위에 3개, 도크에 2개, 책상 위에 1개 있어요."],
])("%s의 판정 문장", (scn, level, title, body) => {
  expect(verdict(FIXTURES[scn]!)).toMatchObject({ level, title, body });
});

it("충전이 멈춘 큐브가 여럿이면 와로 잇는다", () => {
  const s = scene((x) => {
    for (const n of ["D", "E"]) Object.assign(at(x, n), { battPct: 80, charging: false });
  });
  expect(verdict(s).body).toBe("큐브 D와 E가 도크에 있는데 충전되지 않아요. 도크 어댑터를 확인해 주세요.");
});

it("등록한 큐브가 없어도 단추는 달지 않는다(#46)", () => {
  expect(verdict(FIXTURES.empty!).action).toBeUndefined();
  expect(verdict(FIXTURES.good!).action).toBeUndefined();
});

it("큐브 셋만 등록해도 문장이 맞다", () => {
  expect(verdict(FIXTURES.three!)).toMatchObject({
    level: "ok",
    title: "패드와 큐브 3개 모두 연결됐어요",
    body: "패드 위에 3개 있어요.",
  });
});

it("배터리가 30% 이하이고 도크에 없는 큐브를 덧붙인다", () => {
  expect(verdict(FIXTURES.good!).tip).toBe("큐브 F는 배터리가 12%예요. 도크에 올려 두세요.");
  const s = scene((x) => (at(x, "C").battPct = 27));
  expect(verdict(s).tip).toBe("큐브 C, F는 배터리가 30% 이하예요. 도크에 올려 두세요.");
});

it("끊긴 큐브가 여럿이면 이름을 나열한다", () => {
  const s = scene((x) => {
    for (const n of ["C", "F"]) Object.assign(at(x, n), { link: "down", downReason: "link" });
  });
  expect(verdict(s)).toMatchObject({
    title: "큐브 C, F와 연결이 끊겼어요",
    body: "도크에 올리면 충전되면서 다시 연결돼요.",
  });
});

it("우선순위: 패드 끊김이 큐브 끊김보다, 큐브 끊김이 충전 멈춤보다, 충전 멈춤이 살짝 뜸보다 먼저다", () => {
  const s = scene((x) => {
    Object.assign(at(x, "F"), { link: "down", downReason: "link" });
    Object.assign(at(x, "D"), { charging: false });
    at(x, "C").state = "lifted";
  });
  expect(verdict(s).title).toBe("큐브 F와 연결이 끊겼어요");
  at(s, "F").link = "up";
  delete at(s, "F").downReason;
  expect(verdict(s).title).toBe("도크가 충전을 멈췄어요");
  at(s, "D").charging = true;
  expect(verdict(s).title).toBe("큐브 C가 살짝 떴어요");
  s.pad.session = "lost";
  Object.assign(at(s, "F"), { link: "down", downReason: "link" });
  expect(verdict(s).title).toBe("패드가 PC와 연결돼 있지 않아요");
});

it("살짝 뜬 큐브에 맡은 창이 없으면 창 이름 없이 말한다", () => {
  const s = scene((x) => {
    const c = at(x, "C");
    c.state = "lifted";
    x.windows.find((w) => w.id === c.window)!.owner = null;
    c.window = null;
  });
  expect(verdict(s).body).toBe("3초 안에 다시 닿으면 그대로예요.");
});

it("살짝 뜬 큐브가 AI 모드면 기억만 하는 창 이름을 말하지 않는다", () => {
  const s = structuredClone(FIXTURES.lift!);
  at(s, "C").mode = "ai";
  expect(at(s, "C").window).not.toBeNull(); // 창은 기억하고 있다
  expect(verdict(s).body).toBe("3초 안에 다시 닿으면 그대로예요.");
});

it("배터리를 모르는 큐브는 배터리 안내에서 뺀다", () => {
  const s = scene((x) => (at(x, "F").battPct = null));
  expect(verdict(s).tip).toBeUndefined();
});

it("AI가 묻는 큐브가 있으면 두드려 답하라고 알린다(견본 ask)", () => {
  expect(verdict(FIXTURES.ask!)).toEqual({
    level: "warn",
    title: "큐브 B의 GPT가 묻고 있어요",
    body: "파일을 고쳐도 될까요? 큐브를 한 번 두드리면 예, 두 번 두드리면 아니오예요.",
  });
  const s = scene((x) => {
    for (const n of ["A", "B"]) at(x, n).ai = job({ phase: "ask", step: 2, ask: { q: `${n}의 질문`, d: "t" } });
  });
  expect(verdict(s)).toMatchObject({ title: "큐브 A, B의 GPT가 묻고 있어요" });
  expect(verdict(s).body).toContain("A의 질문"); // 처음 묻는 큐브의 질문
});

it("작업이 실패한 큐브는 에러 눈을 알린다", () => {
  const s = scene((x) => (at(x, "B").ai = job({ phase: "fail", step: 3 })));
  expect(verdict(s)).toEqual({
    level: "bad",
    title: "큐브 B의 작업이 실패로 멈췄어요",
    body: "큐브 윗면에 에러 눈이 보여요. 다시 시키면 꺼져요.",
  });
});

it("우선순위: 배터리 다 됨이 묻기보다, 묻기가 실패보다, 둘 다 충전 멈춤 · 살짝 뜸보다 먼저다", () => {
  const s = scene((x) => {
    at(x, "B").ai = job({ phase: "fail", step: 3 });
    at(x, "A").ai = job({ phase: "ask", step: 2, ask: { q: "q", d: "t" } });
    at(x, "C").state = "lifted";
  });
  expect(verdict(s).title).toBe("큐브 A의 GPT가 묻고 있어요");
  delete at(s, "A").ai;
  expect(verdict(s).title).toBe("큐브 B의 작업이 실패로 멈췄어요");
  Object.assign(at(s, "F"), { link: "down", downReason: "lowVolt" });
  expect(verdict(s).title).toBe("큐브 F의 배터리가 다 됐어요");
});

it("창 권한이 없으면 설정을 열라고 알린다", () => {
  const s = scene((x) => void (x.winIssue = "access"));
  expect(verdict(s)).toEqual({
    level: "bad",
    title: "창을 옮기려면 손쉬운 사용 권한이 필요해요",
    body: "시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 요청 창에 나온 항목(앱을 띄운 터미널이나 Electron일 수 있어요)을 켜 주세요. 켜면 몇 초 안에 창 목록이 떠요.",
    action: "access",
  });
});

it("창 번호를 얻지 못하는 macOS면 알리기만 한다", () => {
  const s = scene((x) => void (x.winIssue = "unsupported"));
  expect(verdict(s)).toEqual({
    level: "bad",
    title: "이 macOS에서는 창을 옮길 수 없어요",
    body: "창 번호를 얻는 기능을 찾지 못했어요.",
  });
});

it("창 권한보다 큐브 등록 없음 · 패드 끊김이 먼저고, 문제가 없으면 지금 판정 그대로다", () => {
  expect(verdict(scene((x) => ((x.cubes = []), (x.winIssue = "access")))).title).toBe("등록한 큐브가 없어요");
  expect(verdict(scene((x) => ((x.pad.session = "lost"), (x.winIssue = "access")))).title).toBe(
    "패드가 PC와 연결돼 있지 않아요",
  );
  expect(verdict(scene((x) => void (x.winIssue = null)))).toEqual(verdict(FIXTURES.good!));
});
