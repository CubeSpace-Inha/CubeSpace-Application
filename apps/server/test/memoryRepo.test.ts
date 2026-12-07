import { describe, expect, it } from "vitest";
import { memoryRepo } from "../src/repo";
import { repoContract } from "./repoContract";

describe("memoryRepo", () => {
  repoContract(async () => memoryRepo());

  it("같은 id의 평가는 처음 것만 남는다", async () => {
    const r = memoryRepo();
    await r.addInstall("i1", "h1", 1);
    const row = {
      id: "f1",
      installId: "i1",
      planId: null,
      promptVersion: null,
      edited: null,
      frame: "dev",
      frameVersion: 1,
      items: [{ skill: "s1", kind: "good" as const, version: 1 }],
      at: 1,
    };
    await r.addFeedback(row);
    await r.addFeedback({ ...row, frameVersion: 2 });
    const { feedback } = r.dump() as { feedback: { frameVersion: number }[] };
    expect(feedback.map((f) => f.frameVersion)).toEqual([1]);
  });
});
