import { DEFAULT_FRAMES, type Usage } from "@cubespace/protocol";
import { expect, test } from "vitest";
import { applyFrames } from "../src/frames";
import { emptySnapshot } from "../src/store";

// 개발 틀 프리셋. 기획 과정의 제목 · 권한은 옛 값으로 둔다
const dev = (id: string, frame = "dev"): Usage => ({
  id,
  name: id,
  purpose: "",
  frame,
  priorities: [],
  version: 1,
  savedAt: 0,
  flags: [],
  stages: DEFAULT_FRAMES[0]!.stages.map(({ key, title, access }) => ({
    key,
    title: key === "plan" ? "옛 제목" : title,
    access: key === "plan" ? "write" : access,
    provider: "codex",
    tasks: [],
    skills: [],
  })),
});

test("applyFrames는 아는 틀의 과정 제목 · 권한을 틀 것으로 맞추고 모르는 틀은 그대로 둔다", () => {
  const s = emptySnapshot();
  s.frames = [];
  const gone = dev("u2", "gone");
  const short = { ...dev("u3"), stages: dev("u3").stages.filter((x) => x.key !== "design") }; // 과정이 틀과 다르다
  s.usages = [dev("u1"), structuredClone(gone), structuredClone(short)];
  applyFrames(s, DEFAULT_FRAMES);
  expect(s.usages[0]!.stages[0]).toMatchObject({ title: "기획", access: "read" });
  expect(s.usages[1]).toEqual(gone);
  expect(s.usages[2]).toEqual(short);
  expect(s.frames.map((f) => f.id)).toEqual(["dev", "lecture", "quick"]);
});
