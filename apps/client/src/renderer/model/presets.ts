import {
  settingLabel,
  inRotation,
  orderedPresets,
  type Cube,
  type FrameInfo,
  type Snapshot,
  type Usage,
} from "@cubespace/protocol";

export type Holder = { cube: Cube; stage: string; label: string; now: boolean }; // label = 범위 글, now = 그 큐브의 지금 줄
export type PresetRow = { u: Usage; frame: string; holders: Holder[] }; // frame = 틀 글: "개발 틀" · "강의자료 틀" · "간단"

// 틀 글(시안 frm()): 작은 작업의 틀은 "간단"만, 나머지는 "○○ 틀". 스냅샷에 없는 틀이면 "없는 틀"
export const frameLabel = (frames: FrameInfo[], id: string): string => {
  const f = frames.find((x) => x.id === id);
  return !f ? "없는 틀" : f.size === "small" ? f.name : `${f.name} 틀`;
};

// 공유 전환 목록과 보관함은 현재 배정된 큐브 수와 독립적이다. 순서를 정하기 전에는 최근 저장이 먼저다
export function presetGroups(s: Snapshot): { used: PresetRow[]; unused: PresetRow[] } {
  const used: PresetRow[] = [];
  const unused: PresetRow[] = [];
  for (const u of orderedPresets(s.usages)) {
    const holders: Holder[] = [];
    for (const cube of s.cubes) {
      cube.settings.forEach((x, i) => {
        if (x.usage === u.id)
          holders.push({ cube, stage: x.stage, label: settingLabel(u, x.stage), now: i === cube.current });
      });
    }
    (inRotation(s, u) ? used : unused).push({ u, frame: frameLabel(s.frames, u.frame), holders });
  }
  return { used, unused };
}

export function isUsed(s: Snapshot, usage: string): boolean {
  const u = s.usages.find((u) => u.id === usage);
  return !!u && inRotation(s, u);
}

// 그 큐브의 전환 목록(담은 순서). 프리셋이 사라진 줄은 뺀다
export function cubeList(s: Snapshot, c: Cube): { u: Usage; label: string; now: boolean }[] {
  return c.settings.flatMap((x, i) => {
    const u = s.usages.find((p) => p.id === x.usage);
    return u ? [{ u, label: settingLabel(u, x.stage), now: i === c.current }] : [];
  });
}
