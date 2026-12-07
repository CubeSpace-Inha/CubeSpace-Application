import { expect, it } from "vitest";
import { NAME_MAX } from "@cubespace/protocol";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import {
  addPriority,
  addTask,
  applyText,
  LIMITS,
  removeTask,
  setTask,
  toDraft,
  toUsageDraft,
  toggleSkill,
} from "../src/renderer/model/draft";

const u = FIXTURES.good!.usages[0]!;
const d = toDraft(u);

it("고치기 초안은 그 프리셋의 id를 가진다", () => {
  expect(toDraft(u)).toMatchObject({ editId: u.id, name: u.name, frame: u.frame, loads: [] });
  expect(LIMITS).toEqual({ name: NAME_MAX, priority: 16, task: 60 });
});

it("고치기 초안은 원래 프리셋과 배열을 나눠 쓰지 않는다", () => {
  const c = toDraft(u);
  c.priorities.push("x");
  c.stages[0]!.tasks.push("y");
  expect(u.priorities).not.toContain("x");
  expect(u.stages[0]!.tasks).not.toContain("y");
});

it("과정 이름이 들어 있으면 그 과정의 할 일로 넣는다", () => {
  const r = applyText(FIXTURES.good!.frames, d, "검토에서 성능도 봐 줘");
  expect(r.draft.stages[3]!.tasks.at(-1)).toBe("검토에서 성능도 봐 줘");
  expect(r.stage).toBe(3);
  expect(r.reply).toBe("검토 과정에 한 줄로 넣었어요. 오른쪽에서 문장을 다듬거나 지울 수 있어요.");
  expect(d.stages[3]!.tasks).not.toContain("검토에서 성능도 봐 줘");
});

it("과정 이름이 없으면 일하는 태도로 넣는다", () => {
  const r = applyText(FIXTURES.good!.frames, d, "말은 짧게");
  expect(r.draft.priorities.at(-1)).toBe("말은 짧게");
  expect(r.stage).toBeNull();
  expect(r.reply).toBe(
    "어느 과정인지 없어서 일하는 태도에 넣었어요. 기획, 검토처럼 과정 이름을 넣어 적으면 그 과정의 할 일이 돼요.",
  );
});

it("빈 글은 그대로 둔다", () => {
  const r = applyText(FIXTURES.good!.frames, d, "   ");
  expect(r.draft).toBe(d);
  expect(r.reply).toBe("");
  expect(r.stage).toBeNull();
});

it("할 일은 60자, 태도는 16자에서 자른다", () => {
  const long = "검토 " + "가".repeat(100);
  expect(applyText(FIXTURES.good!.frames, d, long).draft.stages[3]!.tasks.at(-1)).toBe(long.slice(0, 60));
  expect(addTask(d, 0, "나".repeat(100)).stages[0]!.tasks.at(-1)).toBe("나".repeat(60));
  expect(applyText(FIXTURES.good!.frames, d, "다".repeat(40)).draft.priorities.at(-1)).toBe("다".repeat(16));
});

it("같은 태도는 한 번만 들어간다", () => {
  expect(addPriority(d, d.priorities[0]!)).toBe(d);
  expect(addPriority(d, "  ")).toBe(d);
  expect(addPriority(d, " 새 태도 ").priorities.at(-1)).toBe("새 태도");
});

it("할 일을 빈 글로 바꾸면 그대로 둔다", () => {
  expect(setTask(d, 0, 0, "  ")).toBe(d);
  expect(setTask(d, 0, 0, " 바꾼 글 ").stages[0]!.tasks[0]).toBe("바꾼 글");
});

it("할 일을 더하고 지운다", () => {
  const a = addTask(d, 1, "새 일");
  expect(a.stages[1]!.tasks.at(-1)).toBe("새 일");
  expect(addTask(d, 1, " ")).toBe(d);
  const n = a.stages[1]!.tasks.length;
  expect(removeTask(a, 1, n - 1).stages[1]!.tasks).toEqual(d.stages[1]!.tasks);
  expect(removeTask(d, 1, 99)).toBe(d);
});

it("스킬을 켜고 끈다", () => {
  const on = toggleSkill(d, 0, "pc-my-notes");
  expect(on.stages[0]!.skills).toContain("pc-my-notes");
  expect(toggleSkill(on, 0, "pc-my-notes").stages[0]!.skills).not.toContain("pc-my-notes");
});

it("toDraft · toUsageDraft는 led를 그대로 옮긴다", () => {
  const led = { loop: true, palette: ["#FF0000"], frames: [{ ms: 100, px: Array<number>(64).fill(1) }] };
  const c = toDraft({ ...u, led });
  expect(c.led).toEqual(led);
  expect(toUsageDraft(c).led).toEqual(led);
  expect(toDraft(u)).not.toHaveProperty("led");
});

it("toDraft · toUsageDraft는 plan을 남기고 from · why는 뺀다", () => {
  const plan = { id: "p1", promptVersion: "v1", hash: "h1" };
  const c = toDraft({ ...u, plan });
  expect(c.plan).toEqual(plan);
  const out = toUsageDraft({ ...c, from: "sample", why: "off" });
  expect(out.plan).toEqual(plan);
  expect(out).not.toHaveProperty("from");
  expect(out).not.toHaveProperty("why");
  expect(toUsageDraft(toDraft(u))).not.toHaveProperty("plan");
});
