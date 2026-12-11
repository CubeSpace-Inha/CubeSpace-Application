import type { AiView } from "../../model/aiWindow";
import { onMac } from "../../parts/LedActions";
import { AiWindowClose } from "./AiWindowClose";

const phaseLabel = { run: "진행 중", ask: "승인 대기", halt: "중지", done: "완료", fail: "실패" };

export function AiHead({ view, onClose, onList }: { view: AiView; onClose(): void; onList(): void }) {
  const { ai, stage } = view;
  const location = [view.cube && `큐브 ${view.cube.name}`, view.scope, view.cell].filter(Boolean).join(", ");
  const mac = onMac(); // macOS는 제목 줄의 기본 창 단추(닫기 · 최소화 · 확대)로 닫아서 ✕를 따로 두지 않는다
  return (
    <header className="aih">
      <button type="button" className="ib hb" aria-label="대화 목록 열기" onClick={onList}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 5h16v14H4zM9 5v14" />
        </svg>
      </button>
      <div>
        <div className="aiPresetTitle">
          <b title={view.name}>{view.name || "AI 작업"}</b>
          {view.scope && <span>{view.scope}</span>}
        </div>
        {ai && (
          <small role="status">
            {ai.at + 1}/{ai.stages.length} · {stage?.title} ·{" "}
            {ai.ask?.kind === "stage" ? "시작 대기" : phaseLabel[ai.phase]}
          </small>
        )}
      </div>
      {view.pipe.length > 0 && (
        <details className="aiProcedure">
          <summary>절차 보기</summary>
          <div className="aiProcedureBody">
            <small>{location}</small>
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
      {!mac && <AiWindowClose onClose={onClose} />}
    </header>
  );
}
