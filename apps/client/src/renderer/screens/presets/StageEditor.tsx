import { Seg } from "../../parts/Seg";
import { LedIcon } from "../../parts/LedIcon";
import type { AiModel } from "@cubespace/protocol";
import type { Draft } from "../../model/draft";
import { StageAi } from "./StageAi";

export function StageEditor({
  draft,
  index,
  locked,
  models,
  onEdit,
  onStage,
}: {
  draft: Draft;
  index: number;
  locked: boolean;
  models: AiModel[];
  onEdit: (change: (d: Draft) => Draft) => void;
  onStage: (index: number) => void;
}) {
  const stage = draft.stages[index]!;
  const update = (fields: Partial<Pick<typeof stage, "title" | "access" | "model" | "effort">>) =>
    onEdit((d) => ({ ...d, stages: d.stages.map((s) => (s.key === stage.key ? { ...s, ...fields } : s)) }));
  const move = (offset: number) => {
    const next = index + offset;
    onEdit((d) => {
      const stages = [...d.stages];
      [stages[index], stages[next]] = [stages[next]!, stages[index]!];
      return { ...d, stages };
    });
    onStage(next);
  };
  const remove = () => {
    onEdit((d) => ({
      ...d,
      stages: d.stages.filter((s) => s.key !== stage.key),
      loads: d.loads.filter((load) => load.stage !== stage.key),
    }));
    onStage(Math.min(index, draft.stages.length - 2));
  };

  return (
    <fieldset className="stageEditor" disabled={locked} aria-label="단계 편집">
      <div className="stageTitleRow">
        <input
          aria-label="단계 이름"
          placeholder="단계 이름"
          className="tin"
          value={stage.title}
          onChange={(e) => update({ title: e.target.value })}
        />
        <div className="stageTools">
          <button
            type="button"
            aria-label="앞으로 이동"
            title="앞으로 이동"
            disabled={index === 0}
            onClick={() => move(-1)}
          >
            <LedIcon name="left" />
          </button>
          <button
            type="button"
            aria-label="뒤로 이동"
            title="뒤로 이동"
            disabled={index === draft.stages.length - 1}
            onClick={() => move(1)}
          >
            <LedIcon name="right" />
          </button>
          <button
            type="button"
            className="stageRemove"
            aria-label="단계 삭제"
            title="단계 삭제"
            disabled={draft.stages.length <= 1}
            onClick={remove}
          >
            <LedIcon name="trash" />
          </button>
        </div>
      </div>
      <StageAi stage={stage} models={models} base={draft.runSettings} locked={locked} onChange={update} />
      <div className="stageAccess">
        <span>파일 접근 권한</span>
        {draft.runSettings?.readOnly && stage.access === "read" ? (
          <span>프리셋 전체 읽기 전용</span>
        ) : (
          <Seg
            label="파일 접근 권한"
            options={[
              ["read", "읽기만"],
              ["write", "읽기·쓰기"],
            ]}
            value={stage.access}
            onChange={(access) => update({ access })}
          />
        )}
      </div>
    </fieldset>
  );
}
