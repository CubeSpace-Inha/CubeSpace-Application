import type { AiModel } from "@cubespace/protocol";
import type { Codex } from "./codex";

export async function listAiModels(codex: Codex): Promise<AiModel[]> {
  const result: AiModel[] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await codex.call("model/list", cursor ? { cursor } : {});
    if (!page || typeof page !== "object" || !("data" in page) || !Array.isArray(page.data))
      throw new Error("Codex 모델 목록을 읽을 수 없어요.");
    for (const m of page.data) {
      const model = m?.model ?? m?.id;
      if (m?.hidden || typeof model !== "string" || !model) continue;
      result.push({
        model,
        name: typeof m.displayName === "string" ? m.displayName : model,
        isDefault: m.isDefault === true,
        defaultEffort: typeof m.defaultReasoningEffort === "string" ? m.defaultReasoningEffort : undefined,
        efforts: Array.isArray(m.supportedReasoningEfforts)
          ? m.supportedReasoningEfforts.flatMap((e: { reasoningEffort?: string } | null) =>
              typeof e?.reasoningEffort === "string" ? [e.reasoningEffort] : [],
            )
          : [],
      });
    }
    cursor = "nextCursor" in page && typeof page.nextCursor === "string" ? page.nextCursor : undefined;
    if (cursor && cursors.has(cursor)) throw new Error("Codex 모델 목록을 끝까지 읽을 수 없어요.");
    if (cursor) cursors.add(cursor);
  } while (cursor);
  return result;
}
