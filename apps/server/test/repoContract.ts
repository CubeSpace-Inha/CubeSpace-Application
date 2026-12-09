import { describe, expect, it } from "vitest";
import type { GuideApply } from "@cubespace/protocol";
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

    it("공개 범위와 편집 권한을 설치별로 유지한다", async () => {
      const r = await make();
      await r.addInstall("owner", "h1", AT);
      await r.addInstall("other", "h2", AT);
      const guide = { id: "8638e9f0-5355-4bd8-87de-8e4e003ce903", name: "개발", body: "코드 검토" };
      const save = { kind: "save", guide } as const;
      const list = { kind: "list" } as const;
      const publish = { kind: "publish", id: guide.id, published: true } as const;
      const take = { kind: "import", id: guide.id } as const;
      const item = { ...guide, published: true, imports: 0 };
      await r.guides("owner", save);
      expect(await r.guides("other", list)).toEqual({ mine: [], popular: [] });
      expect(await r.guides("other", take)).toBeNull();
      expect(await r.guides("other", publish)).toBeNull();
      expect(await r.guides("owner", publish)).toEqual({ mine: [item], popular: [] });
      expect(await r.guides("other", { kind: "save", guide: { ...guide, body: "변경" } })).toBeNull();
      expect(await r.guides("other", list)).toEqual({ mine: [], popular: [item] });
      expect(await r.guides("owner", take)).toBeNull();
      expect(await r.guides("owner", { ...publish, published: false })).toEqual({
        mine: [{ ...item, published: false }],
        popular: [],
      });
      expect(await r.guides("other", list)).toEqual({ mine: [], popular: [] });
    });

    it("동시 가져오기는 설치당 독립 사본 하나를 만들고 고쳐 둔 사본을 보존한다", async () => {
      const r = await make();
      for (const id of ["owner", "i2", "i3"]) await r.addInstall(id, id, AT);
      const guide = { id: "8638e9f0-5355-4bd8-87de-8e4e003ce903", name: "개발", body: "원본" };
      const other = { ...guide, id: "1638e9f0-5355-4bd8-87de-8e4e003ce903" };
      for (const g of [guide, other]) {
        await r.guides("owner", { kind: "save", guide: g });
        await r.guides("owner", { kind: "publish", id: g.id, published: true });
      }
      const list = { kind: "list" } as const;
      const take = { kind: "import", id: guide.id } as const;
      expect((await r.guides("i2", list))?.popular.map((g) => g.id)).toEqual([other.id, guide.id]);
      const [first, retry] = await Promise.all([r.guides("i2", take), r.guides("i2", take)]);
      expect(first).toEqual(retry);
      expect(first?.mine).toHaveLength(1);
      const copy = first!.mine[0]!;
      expect(copy).toMatchObject({ name: "개발", body: "원본", published: false, imports: 0 });
      expect(copy.id).not.toBe(guide.id);
      const edited = { id: copy.id, name: "개발", body: "나의 편집본" };
      await r.guides("i2", { kind: "save", guide: edited });
      await r.guides("owner", { kind: "save", guide: { ...guide, body: "바뀐 원본" } });
      expect((await r.guides("i2", take))?.mine).toEqual([{ ...edited, published: false, imports: 0 }]);
      const latest = await r.guides("i3", take);
      expect(latest?.mine[0]?.body).toBe("바뀐 원본");
      expect(latest?.popular.map((g) => [g.id, g.imports])).toEqual([
        [guide.id, 2],
        [other.id, 0],
      ]);
      await r.guides("owner", { kind: "publish", id: guide.id, published: false });
      expect((await r.guides("i2", list))?.mine).toEqual([{ ...edited, published: false, imports: 0 }]);
    });

    it("선택한 지침을 동시에 적용해도 한 번만 붙이고 사본 가져오기와 합쳐 한 표만 센다", async () => {
      const r = await make();
      for (const owner of ["author", "reader", "second"]) await r.addInstall(owner, owner, AT);
      const source = {
        id: "8638e9f0-5355-4bd8-87de-8e4e003ce903",
        name: "공개",
        body: "# 첫 규칙\n설명 A\n\n# 둘째 규칙\n설명 B",
      };
      const target = { id: "1638e9f0-5355-4bd8-87de-8e4e003ce903", name: "내 규칙", body: "내 원문" };
      await r.guides("author", { kind: "save", guide: source });
      await r.guides("author", { kind: "publish", id: source.id, published: true });
      await r.guides("reader", { kind: "save", guide: target });
      await r.guides("reader", { kind: "publish", id: target.id, published: true });
      const apply: GuideApply = {
        kind: "apply",
        sourceId: source.id,
        sourceBody: source.body,
        target,
        targetPublished: true,
        create: false,
        mode: "append",
        parts: [2, 3],
      };
      const [first, retry] = await Promise.all([r.guides("reader", apply), r.guides("reader", apply)]);
      expect(first?.mine).toEqual([{ ...target, body: "내 원문\n\n# 둘째 규칙\n설명 B", published: true, imports: 0 }]);
      expect(first?.popular[0]?.imports).toBe(1);
      expect(retry).toEqual(first);
      const copy = { kind: "import", id: source.id } as const;
      expect((await r.guides("reader", copy))?.mine).toHaveLength(2);
      expect((await r.guides("reader", copy))?.popular[0]?.imports).toBe(1);
      await r.guides("second", copy);
      const create: GuideApply = {
        ...apply,
        target: { ...target, id: "9638e9f0-5355-4bd8-87de-8e4e003ce903", body: "" },
        create: true,
        targetPublished: false,
        mode: "replace",
        parts: [],
      };
      const [created, again] = await Promise.all([r.guides("second", create), r.guides("second", create)]);
      expect(created?.mine).toHaveLength(2);
      expect(created?.mine).toContainEqual({ ...create.target, body: source.body, published: false, imports: 0 });
      expect(created?.popular.find((g) => g.id === source.id)?.imports).toBe(2);
      expect(again).toEqual(created);
    });

    it("원본과 대상의 공개 상태와 변경을 확인하고 실패한 적용은 내용과 집계에 남기지 않는다", async () => {
      const r = await make();
      for (const owner of ["author", "reader"]) await r.addInstall(owner, owner, AT);
      const source = { id: "8638e9f0-5355-4bd8-87de-8e4e003ce903", name: "공개", body: "첫 규칙\n\n둘째 규칙" };
      const target = { id: "1638e9f0-5355-4bd8-87de-8e4e003ce903", name: "내 규칙", body: "내 원문" };
      const apply: GuideApply = {
        kind: "apply",
        sourceId: source.id,
        sourceBody: source.body,
        target,
        targetPublished: false,
        create: false,
        mode: "append",
        parts: [0],
      };
      const list = { kind: "list" } as const;
      await r.guides("reader", { kind: "save", guide: target });
      expect(await r.guides("reader", apply)).toBeNull();
      await r.guides("author", { kind: "save", guide: source });
      expect(await r.guides("reader", apply)).toBeNull();
      await r.guides("author", { kind: "publish", id: source.id, published: true });
      expect(await r.guides("reader", { ...apply, sourceBody: "다른 미리보기" })).toBeNull();
      expect(await r.guides("reader", { ...apply, target: { ...target, body: "예전 본문" } })).toBeNull();
      expect(await r.guides("reader", { ...apply, target: { ...target, name: "예전 이름" } })).toBeNull();
      expect(await r.guides("reader", { ...apply, targetPublished: true })).toBeNull();
      expect(await r.guides("reader", { ...apply, target: source, targetPublished: true })).toBeNull();
      expect(await r.guides("author", apply)).toBeNull();
      expect(await r.guides("reader", { ...apply, create: true, target: { ...target, body: "" } })).toBeNull();
      expect(await r.guides("reader", list)).toEqual({
        mine: [{ ...target, published: false, imports: 0 }],
        popular: [{ ...source, published: true, imports: 0 }],
      });
      const results = await Promise.all([r.guides("reader", apply), r.guides("reader", { ...apply, parts: [1] })]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect((await r.guides("reader", list))?.popular[0]?.imports).toBe(1);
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
