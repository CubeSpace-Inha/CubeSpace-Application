import { expect, it } from "vitest";
import { DEFAULT_FRAMES, stagesMatchFrame, stagesOf } from "../src/library";
import { checkDraftModels, cleanDraftModels, draftFrom } from "../src/draft";

const SKILLS = new Set(["a-skill", "b-skill"]);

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

it("숨긴 틀은 고를 수 없다", () => {
  const frames = DEFAULT_FRAMES.map((f) => (f.id === "lecture" ? { ...f, hidden: true as const } : f));
  expect(draftFrom(frames, { ...good(), frame: "lecture" }, "x", "big", SKILLS)).toBeNull();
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

it("용도 글로 지은 이름은 18자에서 자른 뒤 끝 공백이 없다", () => {
  const r = { ...good(), name: "" };
  expect(draftFrom(DEFAULT_FRAMES, r, `${"나".repeat(17)} 다음 말`, "big", SKILLS)!.name).toBe("나".repeat(17));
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

it("개수를 자른다: 우선순위 6, 할 일 8, 스킬 5", () => {
  const many = (n: number, p: string) => Array.from({ length: n }, (_, i) => `${p}${i}`);
  const skills = new Set(many(9, "s"));
  const r = good() as { priorities: unknown[]; stages: { tasks: unknown[]; skills: unknown[] }[] };
  r.priorities = ["", ...many(9, "p")];
  r.stages[0]!.tasks = many(12, "t");
  r.stages[0]!.skills = many(9, "s");
  const d = draftFrom(DEFAULT_FRAMES, r, "x", "big", skills)!;
  expect(d.priorities).toEqual(many(6, "p"));
  expect(d.stages[0]!.tasks).toEqual(many(8, "t"));
  expect(d.stages[0]!.skills).toEqual(many(5, "s"));
});

it("다른 크기의 틀은 고를 수 없다", () => {
  expect(draftFrom(DEFAULT_FRAMES, { ...good(), frame: "quick" }, "x", "big", SKILLS)).toBeNull();
});

it("checkDraftModels: 한도 안의 목록은 그대로, 넘거나 모양이 틀리면 null", () => {
  const ok = [{ model: "gpt", efforts: ["low", "high"] }];
  expect(checkDraftModels(ok)).toEqual(ok);
  expect(checkDraftModels(Array.from({ length: 31 }, (_, i) => ({ model: `m${i}`, efforts: [] })))).toBeNull();
  expect(checkDraftModels([{ model: "m", efforts: Array.from({ length: 11 }, () => "low") }])).toBeNull();
  expect(checkDraftModels([{ model: "a b", efforts: [] }])).toBeNull();
  expect(checkDraftModels([{ model: "x".repeat(81), efforts: [] }])).toBeNull();
  expect(checkDraftModels("gpt")).toBeNull();
});

it("cleanDraftModels: 나쁜 항목을 버리고 세기는 low..max만, 개수를 자른다", () => {
  const out = cleanDraftModels([
    { model: "a b", efforts: ["low"] },
    { model: "wide", efforts: ["minimal", "low", "low", "ultra", "xhigh", "x y"] },
    { model: "wide", efforts: ["high"] },
    ...Array.from({ length: 40 }, (_, i) => ({ model: `m${i}`, efforts: ["max"] })),
  ]);
  expect(out).toHaveLength(30);
  expect(out[0]).toEqual({ model: "wide", efforts: ["low", "xhigh"] });
  expect(checkDraftModels(out)).toEqual(out);
});
