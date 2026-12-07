import { frameInfos, stagesMatchFrame, type LibFrame, type Snapshot } from "@cubespace/protocol";

// 지금 틀을 상태에 싣는다. 저장된 프리셋도 틀 이름 · 과정 제목이 최신으로 보이게 과정 제목 · 권한을 틀 것으로 맞춘다.
// 모르는 틀이나 과정이 틀과 다른 프리셋은 지우지 않고 그대로 둔다(담기 · 시키기에서 막는다)
export function applyFrames(s: Snapshot, frames: LibFrame[]): void {
  s.frames = frameInfos(frames);
  for (const u of s.usages) {
    if (u.customStages) continue;
    const f = frames.find((x) => x.id === u.frame);
    if (!f || !stagesMatchFrame(frames, u)) continue;
    u.stages.forEach((x, i) => {
      x.title = f.stages[i]!.title;
      x.access = f.stages[i]!.access;
    });
  }
}
