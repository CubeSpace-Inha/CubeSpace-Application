import { useLayoutEffect, useRef } from "react";
import type { AiModel, PresetSettings, UsageDraft } from "@cubespace/protocol";
import { useGlide } from "../../hooks/useGlide";
import { effortName, resolveStageAi, shortModelName } from "../../model/effort";

// 과정 목록(시안 .pipe). 누르면 그 과정의 할 일과 스킬이 아래에 보인다. 고른 칸의 숫자 둘레 조각이 미끄러져 옮겨 간다.
// built(만든 과정 수)보다 뒤 칸은 아직 만드는 중이라 점선 숫자로 보인다.
export function StagePipe({
  stages,
  index,
  built = stages.length,
  models = [],
  base,
  onPick,
}: {
  stages: (UsageDraft["stages"][number] & { provider?: string })[];
  index: number;
  built?: number;
  models?: AiModel[];
  base?: PresetSettings;
  onPick: (i: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rail = ref.current;
    const selected = rail?.children[index];
    if (!rail || !selected || rail.scrollWidth <= rail.clientWidth) return;
    const track = rail.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    if (item.left < track.left) rail.scrollLeft += item.left - track.left;
    else if (item.right > track.right) rail.scrollLeft += item.right - track.right;
  }, [index, stages.length]);
  useGlide(ref, '[aria-pressed="true"] .num');
  return (
    <div ref={ref} className="pipe" role="group" aria-label="과정">
      {stages.map((st, i) => {
        const ai = resolveStageAi(st, base, models);
        return (
          <button
            key={st.key}
            type="button"
            className={i < built ? "pn" : "pn wait"}
            aria-pressed={i === index}
            onClick={() => onPick(i)}
          >
            <span className="num">{i + 1}</span>
            <b>{st.title || "제목 없는 단계"}</b>
            <small>{ai.model ? shortModelName(ai.model.name) : (ai.modelId ?? "")}</small>
            <small>{ai.effort ? effortName(ai.effort) : ""}</small>
          </button>
        );
      })}
    </div>
  );
}
