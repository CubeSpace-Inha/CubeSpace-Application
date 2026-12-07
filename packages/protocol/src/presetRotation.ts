import { stagesMatchFrame } from "./library";
import type { Cube, Snapshot, Usage } from "./snapshot";
import { filterSettings } from "./usage";

export function inRotation(s: Snapshot, u: Usage): boolean {
  return u.inRotation ?? s.cubes.some((c) => c.settings.some((x) => x.usage === u.id));
}

export function orderedPresets(usages: Usage[]): Usage[] {
  return [...usages].sort((a, b) => (a.listOrder ?? -1) - (b.listOrder ?? -1) || b.savedAt - a.savedAt);
}

export function setPresetInRotation(s: Snapshot, id: string, enabled: boolean, before?: string | null) {
  const u = s.usages.find((x) => x.id === id);
  if (!u) throw new Error("없는 프리셋이에요");
  if (before !== undefined) {
    const rows = orderedPresets(s.usages.filter((item) => item.id !== id && inRotation(s, item) === enabled));
    const index = before === null ? rows.length : rows.findIndex((item) => item.id === before);
    if (index < 0) throw new Error("목록이 변경됐어요. 놓을 위치를 다시 골라 주세요");
    rows.splice(index, 0, u);
    rows.forEach((item, i) => {
      item.listOrder = i;
    });
  } else if (inRotation(s, u) !== enabled) {
    delete u.listOrder;
  }
  u.inRotation = enabled;
  if (!enabled) {
    for (const c of s.cubes) filterSettings(c, (x) => x.usage !== id);
  }
}

export function selectCubePreset(s: Snapshot, c: Cube, usage: string, stage?: string) {
  const preset = s.usages.find((u) => u.id === usage);
  if (!preset) throw new Error(stage === undefined ? "없는 프리셋이에요" : "없는 용도나 단계예요");
  if (!s.frames.some((item) => item.id === preset.frame)) throw new Error("틀을 찾을 수 없어요");
  if (!stagesMatchFrame(s.frames, preset)) throw new Error("프리셋의 과정이 틀과 달라요");
  const current = c.settings[c.current];
  const selected = stage === undefined ? (current?.usage === usage ? current.stage : "all") : stage;
  if (selected !== "all" && !preset.stages.some((x) => x.key === selected)) throw new Error("없는 용도나 단계예요");
  preset.inRotation = true;
  c.settings = [{ usage, stage: selected }];
  c.current = 0;
  // 이미 열린 회전 목록의 타이머가 이전 선택을 다시 확정하지 않도록 한다.
  if (s.picker?.slot === c.slot && s.picker.kind === "usage") s.picker = null;
}
