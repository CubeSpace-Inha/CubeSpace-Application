import type { AiModel } from "@cubespace/protocol";

// 생각 세기 표시 이름. 모르는 값은 서버가 준 그대로 보인다
const NAMES: Record<string, string> = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra High",
  max: "Max",
  ultra: "Ultra",
};

export const effortName = (e: string): string => NAMES[e] ?? e;

// 실행과 같은 순서로 단계의 모델 · 세기를 정한다: 단계 값 → 프리셋 값 → 기본 모델 · 그 기본 세기
export function resolveStageAi(
  stage: { model?: string; effort?: string },
  base: { model?: string; effort?: string } | undefined,
  models: AiModel[],
): { model?: AiModel; modelId?: string; effort?: string } {
  const modelId = stage.model ?? base?.model;
  const model = modelId ? models.find((m) => m.model === modelId) : models.find((m) => m.isDefault);
  return {
    model,
    modelId: modelId ?? model?.model,
    effort: stage.effort ?? base?.effort ?? model?.defaultEffort,
  };
}

// 과정 줄에는 "GPT-"를 뗀 이름을 쓴다
export const shortModelName = (name: string): string => name.replace(/^GPT-/, "");

// 막대에 놓는 세기. 모델이 지원하는 것 중 이 다섯 단계만 쓴다(ultra는 뺀다)
const STOPS = ["low", "medium", "high", "xhigh", "max"];
export const effortStops = (efforts: string[]): string[] => STOPS.filter((e) => efforts.includes(e));

// 막대에 없는 세기(ultra · minimal 등)의 손잡이 자리: 세기 순서로 가장 가까운 칸
const ORDER = ["none", "minimal", ...STOPS, "ultra"];
export function nearestStop(stops: string[], effort: string | undefined): number {
  const rank = ORDER.indexOf(effort ?? "");
  if (rank < 0 || stops.length === 0) return Math.max(0, stops.indexOf(effort ?? ""));
  let best = 0;
  stops.forEach((s, k) => {
    if (Math.abs(ORDER.indexOf(s) - rank) < Math.abs(ORDER.indexOf(stops[best]!) - rank)) best = k;
  });
  return best;
}
