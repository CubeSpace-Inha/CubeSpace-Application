export const GUIDE_NAME_MAX = 60;
export const GUIDE_BODY_MAX = 12_000;

export type Guide = { id: string; name: string; body: string };
export type GuideItem = Guide & { published: boolean; imports: number };
export type GuideShelf = { mine: GuideItem[]; popular: GuideItem[] };
export type GuideApply = {
  kind: "apply";
  sourceId: string;
  sourceBody: string;
  target: Guide;
  create: boolean;
  targetPublished: boolean;
  mode: "replace" | "append";
  parts: number[];
};
export type GuideCommand =
  | GuideApply
  | { kind: "list" }
  | { kind: "save"; guide: Guide }
  | { kind: "publish"; id: string; published: boolean }
  | { kind: "import"; id: string };

const guideId = (v: unknown) => typeof v === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const validText = (v: unknown, max: number) =>
  typeof v === "string" && !!v.trim() && v.length <= max && !v.includes("\0") && !/[\uD800-\uDFFF]/u.test(v);

export const isGuideBody = (v: unknown): v is string => validText(v, GUIDE_BODY_MAX);

export function isGuide(value: unknown): value is Guide {
  const g = value as Partial<Guide> | null;
  return !!g && guideId(g.id) && validText(g.name, GUIDE_NAME_MAX) && isGuideBody(g.body);
}

export function isGuideCommand(value: unknown): value is GuideCommand {
  if (!value || typeof value !== "object" || !("kind" in value)) return false;
  switch (value.kind) {
    case "list":
      return true;
    case "save":
      return "guide" in value && isGuide(value.guide);
    case "publish":
      return "id" in value && guideId(value.id) && "published" in value && typeof value.published === "boolean";
    case "apply": {
      const c = value as Partial<GuideApply>;
      const target = c.target;
      return (
        guideId(c.sourceId) &&
        isGuideBody(c.sourceBody) &&
        typeof c.create === "boolean" &&
        typeof c.targetPublished === "boolean" &&
        !!target &&
        guideId(target.id) &&
        target.id.toLowerCase() !== c.sourceId!.toLowerCase() &&
        validText(target.name, GUIDE_NAME_MAX) &&
        (c.create ? target.body === "" && !c.targetPublished : isGuideBody(target.body)) &&
        (c.mode === "replace" || c.mode === "append") &&
        Array.isArray(c.parts) &&
        c.parts.length <= GUIDE_BODY_MAX &&
        (c.mode === "replace" ? !c.parts.length : c.parts.length > 0) &&
        c.parts.every((i) => Number.isSafeInteger(i) && i >= 0)
      );
    }
    case "import":
      return "id" in value && guideId(value.id);
    default:
      return false;
  }
}

export function isGuideShelf(value: unknown): value is GuideShelf {
  const shelf = value as Partial<GuideShelf> | null;
  const items = (v: unknown) =>
    Array.isArray(v) &&
    v.every(
      (g: GuideItem) =>
        isGuide(g) && typeof g.published === "boolean" && Number.isSafeInteger(g.imports) && g.imports >= 0,
    );
  return !!shelf && items(shelf.mine) && items(shelf.popular);
}

export function guideContent({ id, name, body }: Guide): Guide {
  return { id, name, body };
}
