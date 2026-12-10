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
