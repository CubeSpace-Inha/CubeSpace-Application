import type { UsageDraft } from "@cubespace/protocol";
import { createApi } from "../src/api";
import type { Store } from "../src/store";
import { anyDir, defaultLibrary, noCloud, noAccount, noSkills } from "./rig";

export function presetTestApi(store: Store) {
  store.change((s) => {
    s.cloud.on = true;
  });
  const api = createApi(store, {
    discovered: () => [],
    rescan: () => false,
    tryPair() {},
    find: () => false,
    command() {},
    skills: noSkills,
    account: noAccount,
    isDir: anyDir,
    cloud: noCloud,
    library: defaultLibrary,
    assistant: {
      revise: async () => {
        throw new Error("이 시험은 첨삭을 호출하지 않아요");
      },
      review: async () => ({ errors: [], suggestions: [] }),
    },
  });
  async function reviewAndSave(draft: UsageDraft, id?: string) {
    const version = store.get().usages.find((u) => u.id === id)?.version;
    const review = await api.reviewUsage(draft, id, version);
    if (!review.token) throw new Error(review.errors.map((e) => e.text).join("\n") || "검토 확인값이 없어요");
    return api.saveUsage(draft, id, review.token);
  }
  return { ...api, reviewAndSave };
}
