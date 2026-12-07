import { describe, expect, it } from "vitest";
import type { DraftRow, FeedbackRow, Repo } from "../src/repo";

const D1 = "2026-12-07";
const D2 = "2026-12-08";
const AT = Date.UTC(2026, 11, 7, 12);
const ZERO = { n: 0, tokens: 0 };

const draftRow = (planId: string, installId: string): DraftRow => ({
  planId,
  installId,
  promptVersion: "draft-v1",
  libraryVersion: "0123456789abcdef",
  size: "big",
  frame: "dev",
  skills: [],
  purpose: null,
  draft: null,
  at: AT,
});

const feedbackRow = (id: string, installId: string): FeedbackRow => ({
  id,
  installId,
  planId: null,
  promptVersion: null,
  edited: null,
  frame: "dev",
  frameVersion: 1,
  items: [{ skill: "s1", kind: "good", version: 1 }],
  at: AT,
});

// 저장소 구현이 지킬 규칙. 메모리 구현과 Postgres 구현(Task 9)이 같은 시험을 부른다.
// Postgres의 drafts · feedback은 installs를 가리키므로 설치를 먼저 넣는다
export function repoContract(
  make: () => Promise<Repo>,
  o: { feedbackRows?: (repo: Repo) => Promise<FeedbackRow[]> } = {},
): void {
  describe("저장소 계약", () => {
    it("설치를 넣고 키 해시로 찾는다", async () => {
      const r = await make();
      await r.addInstall("i1", "h1", AT);
      expect(await r.installOf("h1")).toBe("i1");
      expect(await r.installOf("h2")).toBeNull();
    });

    it("같은 설치의 선택은 교체되고 공개 스킬별 표는 설치당 하나씩 합산된다", async () => {
      const r = await make();
      await r.addInstall("i1", "h1", AT);
      await r.addInstall("i2", "h2", AT);
      const visible = ["a", "b"];
      expect(await r.syncSkillLikes("i1", ["a", "b"], visible)).toEqual({ a: 1, b: 1 });
      expect(await r.syncSkillLikes("i2", ["a"], visible)).toEqual({ a: 2, b: 1 });
      expect(await r.syncSkillLikes("i1", ["a", "a"], visible)).toEqual({ a: 2 });
      expect(await r.syncSkillLikes("i1", [], visible)).toEqual({ a: 1 });
      expect(await r.syncSkillLikes("i1", [], ["b"])).toEqual({});
      await Promise.all([r.syncSkillLikes("i1", ["a"], visible), r.syncSkillLikes("i1", ["b"], visible)]);
      const totals = await r.syncSkillLikes("i2", [], visible);
      expect(Object.values(totals)).toEqual([1]);
    });

    it("bump는 더해지고 날 · 종류 · 칸마다 따로 센다", async () => {
      const r = await make();
      expect(await r.count(D1, "llm", "all")).toEqual(ZERO);
      await r.bump(D1, "llm", "all", 1, 100);
      await r.bump(D1, "llm", "all", 2, 50);
      expect(await r.count(D1, "llm", "all")).toEqual({ n: 3, tokens: 150 });
      expect(await r.count(D2, "llm", "all")).toEqual(ZERO);
      expect(await r.count(D1, "draftKey", "all")).toEqual(ZERO);
      expect(await r.count(D1, "llm", "other")).toEqual(ZERO);
    });

    it("take는 한도 3에 동시에 다섯 번 불러도 셋만 된다", async () => {
      const r = await make();
      const got = await Promise.all(Array.from({ length: 5 }, () => r.take(D1, "installIp", "ip1", 3)));
      expect(got.filter(Boolean)).toHaveLength(3);
      expect(await r.count(D1, "installIp", "ip1")).toEqual({ n: 3, tokens: 0 });
      expect(await r.take(D1, "installIp", "ip2", 3)).toBe(true);
      expect(await r.take(D2, "installIp", "ip1", 3)).toBe(true);
      expect(await r.take(D1, "draftKey", "x", 0)).toBe(false);
      expect(await r.count(D1, "draftKey", "x")).toEqual(ZERO);
    });

    it("draftOwner는 초안을 만든 설치를 돌려주고 모르면 null", async () => {
      const r = await make();
      await r.addInstall("i1", "h1", AT);
      await r.addDraft(draftRow("p1", "i1"));
      expect(await r.draftOwner("p1")).toBe("i1");
      expect(await r.draftOwner("p2")).toBeNull();
    });

    it("같은 id의 평가는 두 번째부터 아무 일도 하지 않는다", async () => {
      const r = await make();
      await r.addInstall("i1", "h1", AT);
      await r.addFeedback(feedbackRow("f1", "i1"));
      await expect(r.addFeedback({ ...feedbackRow("f1", "i1"), frameVersion: 2 })).resolves.toBeUndefined();
      // 처음 행이 남아야 한다(on conflict do update면 여기서 깨진다)
      if (o.feedbackRows) expect((await o.feedbackRows(r)).map((f) => f.frameVersion)).toEqual([1]);
    });
  });
}
