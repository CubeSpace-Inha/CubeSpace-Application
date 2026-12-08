import {
  appliedGuideBody,
  guideContent,
  type CubeSpaceApi,
  type GuideItem,
  type GuideShelf,
} from "@cubespace/protocol";

// null은 적용만 한 원본이다. 이전 미리보기에 저장된 사본 ID도 그대로 읽는다.
export type PreviewGuides = { shelf: GuideShelf; copies: Record<string, string | null> };

export function previewGuideLibrary(data: PreviewGuides): CubeSpaceApi["guideLibrary"] {
  const { mine, popular } = data.shelf;
  const find = (items: GuideItem[], id: string) => items.find((g) => g.id.toLowerCase() === id.toLowerCase());
  function recordImport(item: GuideItem) {
    if (Object.hasOwn(data.copies, item.id)) return;
    data.copies[item.id] = null;
    item.imports += 1;
    popular.sort((a, b) => b.imports - a.imports || a.id.localeCompare(b.id));
  }
  return async (command) => {
    if (command.kind === "save") {
      const id = command.guide.id.toLowerCase();
      const item = find(mine, id);
      const content = { ...guideContent(command.guide), id };
      if (item) Object.assign(item, content);
      else {
        if (find(popular, id)) throw new Error("다른 사용자의 지침이에요.");
        mine.push({ ...content, published: false, imports: 0 });
      }
    }
    if (command.kind === "publish") {
      const item = find(mine, command.id);
      if (!item) throw new Error("내 지침을 찾을 수 없어요.");
      item.published = command.published;
    }
    if (command.kind === "import") {
      const item = find(popular, command.id);
      if (!item?.published) throw new Error("공개 지침을 찾을 수 없어요.");
      if (!data.copies[item.id]) {
        const id = crypto.randomUUID();
        mine.push({ ...guideContent(item), id, published: false, imports: 0 });
        recordImport(item);
        data.copies[item.id] = id;
      }
    }
    if (command.kind === "apply") {
      const source = find(popular, command.sourceId);
      if (!source?.published || source.body !== command.sourceBody) {
        throw new Error("공개 지침이 변경되었거나 공유가 해제되었어요. 다시 확인해 주세요.");
      }
      const body = appliedGuideBody(command);
      if (body === null) throw new Error("적용할 항목과 본문 길이를 확인해 주세요.");
      const id = command.target.id.toLowerCase();
      const target = find(mine, id);
      if (target) {
        if (
          target.name !== command.target.name ||
          target.published !== command.targetPublished ||
          (target.body !== body && (command.create || target.body !== command.target.body))
        ) {
          throw new Error("대상 지침이 변경되었어요. 다시 확인해 주세요.");
        }
        target.body = body;
      } else {
        if (!command.create || find(popular, id)) throw new Error("내 보관함의 적용 대상을 다시 확인해 주세요.");
        mine.push({ id, name: command.target.name, body, published: false, imports: 0 });
      }
      recordImport(source);
    }
    return structuredClone(data.shelf);
  };
}
