import { DEFAULT_FRAMES, stagesMatchFrame, stagesOf } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { draftAsk, draftFrom, type DraftSkill } from "../src/draft";

const SKILLS: DraftSkill[] = [
  { id: "a-skill", name: "에이", desc: "첫째 스킬" },
  { id: "b-skill", name: "비", desc: "둘째 스킬" },
];

const good = () => ({
  name: "블로그 만들기",
  frame: "dev",
  priorities: ["빠른 출시", "읽기 쉬움"],
  stages: [
    { tasks: ["목표 정리"], skills: ["a-skill"] },
    { tasks: ["구조 설계"], skills: [] },
    { tasks: ["코드 작성"], skills: ["b-skill"] },
    { tasks: ["결과 검토"], skills: [] },
  ],
});

const objects = (n: unknown, out: Record<string, unknown>[] = []) => {
  if (Array.isArray(n)) n.forEach((x) => objects(x, out));
  else if (n && typeof n === "object") {
    out.push(n as Record<string, unknown>);
    Object.values(n).forEach((x) => objects(x, out));
  }
  return out;
};

const enumOf = (schema: Record<string, unknown>) =>
  ((schema.properties as Record<string, { enum: string[] }>).frame as { enum: string[] }).enum;

it("스키마: frame enum이 크기를 따르고 제한 키워드가 없다", () => {
  expect(enumOf(draftAsk(DEFAULT_FRAMES, "x", "small", SKILLS).schema)).toEqual(["quick"]);
  const big = draftAsk(DEFAULT_FRAMES, "x", "big", SKILLS).schema;
  expect(enumOf(big)).toEqual(["dev", "lecture"]);
  const objs = objects(big);
  for (const o of objs) {
    for (const k of ["minLength", "maxLength", "minItems", "maxItems"]) expect(k in o).toBe(false);
    if (o.type === "object") {
      expect(o.additionalProperties).toBe(false);
      expect(Array.isArray(o.required)).toBe(true);
    }
  }
});

it("숨긴 틀은 고를 수 없다", () => {
  const frames = DEFAULT_FRAMES.map((f) => (f.id === "lecture" ? { ...f, hidden: true as const } : f));
  expect(enumOf(draftAsk(frames, "x", "big", SKILLS).schema)).toEqual(["dev"]);
  expect(draftAsk(frames, "x", "big", SKILLS).system).not.toContain("자료 조사");
  expect(draftFrom(frames, { ...good(), frame: "lecture" }, "x", "big", SKILLS)).toBeNull();
});

it("system에 과정 이름, user에 용도 글과 스킬 id", () => {
  const a = draftAsk(DEFAULT_FRAMES, "강의 슬라이드 만들기", "big", SKILLS);
  for (const t of ["기획", "설계", "구현", "검토", "자료 조사", "작성"]) expect(a.system).toContain(t);
  expect(a.user).toContain("강의 슬라이드 만들기");
  expect(a.user).toContain("a-skill");
  expect(a.user).toContain("b-skill");
});

it("맞는 값은 틀에 맞는 초안이고 stagesOf가 던지지 않는다", () => {
  const d = draftFrom(DEFAULT_FRAMES, good(), "블로그", "big", SKILLS)!;
  expect(d).not.toBeNull();
  expect(stagesMatchFrame(DEFAULT_FRAMES, d)).toBe(true);
  expect(d.flags).toEqual([]);
  expect(d.purpose).toBe("블로그");
  expect(d.stages[2]).toMatchObject({ key: "implement", title: "구현", access: "write" });
  expect(() => stagesOf(DEFAULT_FRAMES, d)).not.toThrow();
});

it("과정이 셋뿐인 dev는 null", () => {
  const r = good();
  r.stages.pop();
  expect(draftFrom(DEFAULT_FRAMES, r, "x", "big", SKILLS)).toBeNull();
});

it("없는 스킬 id는 빠지고 나머지는 남는다", () => {
  const r = good();
  r.stages[0]!.skills = ["nope", "a-skill"];
  expect(draftFrom(DEFAULT_FRAMES, r, "x", "big", SKILLS)!.stages[0]!.skills).toEqual(["a-skill"]);
});

it("30자 이름은 20자", () => {
  const r = { ...good(), name: "가".repeat(30) };
  expect(draftFrom(DEFAULT_FRAMES, r, "x", "big", SKILLS)!.name).toBe("가".repeat(20));
});

it("이름이 비면 용도 글의 앞 18자", () => {
  const r = { ...good(), name: "   " };
  expect(draftFrom(DEFAULT_FRAMES, r, "나".repeat(30), "big", SKILLS)!.name).toBe("나".repeat(18));
});

it("할 일이 빈 과정은 null", () => {
  const r = good();
  r.stages[1]!.tasks = ["  "];
  expect(draftFrom(DEFAULT_FRAMES, r, "x", "big", SKILLS)).toBeNull();
});

it("작은 작업인데 frame이 dev면 null, quick이면 할 일은 16자", () => {
  expect(draftFrom(DEFAULT_FRAMES, good(), "x", "small", SKILLS)).toBeNull();
  const q = { name: "빠른", frame: "quick", priorities: [], stages: [{ tasks: ["다".repeat(40)], skills: [] }] };
  const d = draftFrom(DEFAULT_FRAMES, q, "x", "small", SKILLS)!;
  expect(d.stages[0]!.tasks).toEqual(["다".repeat(16)]);
  expect(stagesMatchFrame(DEFAULT_FRAMES, d)).toBe(true);
});

it("객체가 아닌 값은 null", () => {
  for (const v of [null, "글", [], 3, undefined]) expect(draftFrom(DEFAULT_FRAMES, v, "x", "big", SKILLS)).toBeNull();
});

it("글이 아닌 할 일만 빠지고, 같은 스킬 둘은 하나, 한도로 자른다", () => {
  const r = good() as { priorities: unknown[]; stages: { tasks: unknown[]; skills: unknown[] }[] };
  r.priorities = ["가".repeat(30), 5, ""];
  r.stages[0]!.tasks = [7, "할 일", "".padEnd(3), "나".repeat(80)];
  r.stages[0]!.skills = ["a-skill", "a-skill"];
  const d = draftFrom(DEFAULT_FRAMES, r, "x", "big", SKILLS)!;
  expect(d.priorities).toEqual(["가".repeat(16)]);
  expect(d.stages[0]!.tasks).toEqual(["할 일", "나".repeat(60)]);
  expect(d.stages[0]!.skills).toEqual(["a-skill"]);
});
