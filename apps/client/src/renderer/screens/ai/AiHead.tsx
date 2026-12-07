import type { AiView } from "../../model/aiWindow";
import { AiPipe } from "./AiPipe";

const phaseLabel = { run: "진행 중", ask: "승인 대기", halt: "중지", done: "완료", fail: "실패" };

export function AiHead({ view }: { view: AiView }) {
  const { ai, stage } = view;
  const location = [view.cube && `큐브 ${view.cube.name}`, view.scope, view.cell].filter(Boolean).join(", ");
  return (
    <header className="aih">
      <div>
        <b title={ai?.task}>{ai?.task ?? (view.name || "AI 작업")}</b>
        {ai && (
          <small>
            {ai.at + 1}/{ai.stages.length} · {stage?.title} · {phaseLabel[ai.phase]}
          </small>
        )}
      </div>
      {view.pipe.length > 0 && (
        <details className="aiProcedure">
          <summary>절차 보기</summary>
          <div className="aiProcedureBody">
            {ai && <b>{view.name}</b>}
            <small>{location}</small>
            <AiPipe pipe={view.pipe} />
            {view.tasks.length > 0 && (
              <section>
                <h4 className="aicap">{stage?.title}에서 맡기는 일</h4>
                <ul className="aitasks">
                  {view.tasks.map((task, i) => (
                    <li key={i}>{task}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </details>
      )}
    </header>
  );
}
