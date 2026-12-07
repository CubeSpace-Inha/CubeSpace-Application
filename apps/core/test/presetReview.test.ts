import { describe, expect, it, vi } from "vitest";
import { DEFAULT_FRAMES, draftFromSample } from "@cubespace/protocol";
import { createApi, type Side } from "../src/api";
import { createStore } from "../src/store";
import { anyDir, defaultLibrary, noCloud, noAccount, noSkills } from "./rig";

function setup() {
  const store = createStore();
  store.change((s) => {
    s.account.state = "on";
  });
  const assistant = {
    revise: async () => ({ draft: null, reply: "어느 단계를 바꿀까요?" }),
    review: vi.fn(async () => ({ errors: [] as string[], suggestions: ["출처도 적어 보세요"] })),
  };
  const side: Side = {
    account: noAccount,
    skills: noSkills,
    isDir: anyDir,
    command() {},
    find: () => false,
    tryPair() {},
    padCubes: () => [],
    assistant,
    library: defaultLibrary,
    cloud: noCloud,
  };
  const api = createApi(store, side);
  const d = draftFromSample(DEFAULT_FRAMES, "교정", "small");
  return { store, api, d, assistant };
}

describe("최신 초안만 확정", () => {
  it("검토 없이 저장하거나 검토 뒤 내용을 바꾸면 거절하고 같은 확정을 재시도해도 한 번만 저장한다", async () => {
    const { api, d, store } = setup();
    await expect(api.saveUsage(d)).rejects.toThrow(/검토/);
    const r = await api.reviewUsage(d);
    expect(r.token).toBeTruthy();
    await expect(api.saveUsage({ ...d, purpose: "다른 용도" }, undefined, r.token)).rejects.toThrow(/검토/);
    const id = await api.saveUsage(d, undefined, r.token);
    expect(await api.saveUsage(d, undefined, r.token)).toBe(id);
    expect(store.get().usages.map((u) => u.version)).toEqual([1]);
  });

  it("구조 오류·내용 오류·연결 실패를 통과시키지 않는다", async () => {
    const { api, d, store, assistant } = setup();
    expect((await api.reviewUsage({ ...d, stages: [] })).errors.length).toBeGreaterThan(0);
    expect(assistant.review).not.toHaveBeenCalled();
    assistant.review.mockResolvedValueOnce({ errors: ["서로 충돌하는 지시"], suggestions: [] });
    expect((await api.reviewUsage(d)).token).toBeUndefined();
    store.change((s) => {
      s.account.state = "off";
    });
    await expect(api.reviewUsage(d)).rejects.toThrow(/연결/);
  });
});

it("pipe에서 빈 선택 인자가 null로 전달되어도 신규 프리셋을 검토하고 확정할 수 있다", async () => {
  const { api, d } = setup();
  const args: Parameters<typeof api.reviewUsage> = JSON.parse(JSON.stringify([d, undefined, undefined]));
  const { token } = await api.reviewUsage(...args);
  const save: Parameters<typeof api.saveUsage> = JSON.parse(JSON.stringify([d, undefined, token]));
  expect(await api.saveUsage(...save)).toBe("u1");
});

it("같은 기존 판에서 두 편집자가 검토해도 먼저 확정한 판을 덮어쓰지 않는다", async () => {
  const { api, d } = setup();
  const first = await api.reviewUsage(d);
  const id = await api.saveUsage(d, undefined, first.token);
  const a = { ...d, name: "첫 편집" };
  const b = { ...d, name: "다른 편집" };
  const reviews = await Promise.all([api.reviewUsage(a, id, 1), api.reviewUsage(b, id, 1)]);
  await api.saveUsage(a, id, reviews[0].token);
  await expect(api.saveUsage(b, id, reviews[1].token)).rejects.toThrow(/저장된 판이 바뀌었어요/);
  const saved = (await api.getSnapshot()).usages[0]!;
  expect([saved.name, saved.version]).toEqual(["첫 편집", 2]);
});

it("첨삭 도중 계정을 끊으면 늦게 도착한 모델 응답을 적용하지 않는다", async () => {
  const { api, store, d, assistant } = setup();
  let revised!: (value: { draft: null; reply: string }) => void;
  vi.spyOn(assistant, "revise").mockReturnValueOnce(
    new Promise((r) => {
      revised = r;
    }),
  );
  const revising = api.reviseUsage(d, [{ who: "u", text: "다시 정리해 줘" }]);
  store.change((s) => {
    s.account.state = "off";
  });
  revised({ draft: null, reply: "변경했어요" });
  await expect(revising).rejects.toThrow(/연결/);
});

it("기존 그림을 그대로 적용하면 같은 판을 유지한다", async () => {
  const { api, store, d } = setup();
  const review = await api.reviewUsage(d);
  const id = await api.saveUsage(d, undefined, review.token);
  expect(await api.saveUsage(d, id)).toBe(id);
  expect(store.get().usages[0]?.version).toBe(1);
});

it("검토 뒤 연결이 끊긴 채 확정하면 초안은 저장하지 않고 다시 검토할 수 있다", async () => {
  const { api, store, d } = setup();
  const first = await api.reviewUsage(d);
  store.change((s) => {
    s.account.state = "off";
  });
  await expect(api.saveUsage(d, undefined, first.token)).rejects.toThrow(/다시 검토/);
  expect(store.get().usages).toHaveLength(0);
  store.change((s) => {
    s.account.state = "on";
  });
  await expect(api.saveUsage(d, undefined, first.token)).rejects.toThrow(/다시 검토/);
  const second = await api.reviewUsage(d);
  expect(await api.saveUsage(d, undefined, second.token)).toBe("u1");
});
