import type { CubeSpaceApi } from "./api";
import { guideContent, isGuide, isGuideCommand, type Guide, type GuideShelf } from "./guide";

// 보관함에서 확인한 내 사본만 기본값으로 쓴다. 저장과 선택 요청이 앞선 응답에 덮이지 않게 순서대로 처리한다.
export function guideApi(
  remote: CubeSpaceApi["guideLibrary"],
  active: () => Guide | undefined,
  apply: (guide: Guide | null) => void,
): Pick<CubeSpaceApi, "guideLibrary" | "setDefaultGuide"> {
  let mine: GuideShelf["mine"] = [];
  let pending: Promise<unknown> = Promise.resolve();
  function enqueue<T>(run: () => Promise<T>) {
    const result = pending.then(run);
    pending = result.catch(() => undefined);
    return result;
  }
  return {
    guideLibrary(command) {
      return enqueue(async () => {
        if (!isGuideCommand(command)) throw new Error("지침 이름과 본문을 확인해 주세요.");
        const shelf = await remote(command);
        mine = structuredClone(shelf.mine);
        const previous = active();
        const updated = previous && mine.find((g) => g.id === previous.id);
        if (updated && (updated.name !== previous.name || updated.body !== previous.body)) apply(guideContent(updated));
        return shelf;
      });
    },
    setDefaultGuide(guide) {
      return enqueue(async () => {
        if (guide === null) return apply(null);
        if (!isGuide(guide)) throw new Error("기본 지침을 확인해 주세요.");
        if (!mine.some((g) => g.id === guide.id)) mine = (await remote({ kind: "list" })).mine;
        const item = mine.find((g) => g.id === guide.id);
        if (!item) throw new Error("내 보관함에 저장한 지침을 선택해 주세요.");
        apply(guideContent(item));
      });
    },
  };
}
