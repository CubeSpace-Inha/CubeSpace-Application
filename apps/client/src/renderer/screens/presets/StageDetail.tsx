import { useEffect, useRef } from "react";
import type { Skill, UsageStage } from "@cubespace/protocol";
import { providerName } from "../../model/provider";
import { rise } from "../../parts/motion";

// 고른 과정의 할 일과 스킬(시안 .sd). 보기만 한다. 과정을 바꾸면 줄이 0.03초 간격으로 올라온다.
export function StageDetail({ stage, skills }: { stage: UsageStage; skills: Skill[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef(stage.key);
  useEffect(() => {
    if (shown.current === stage.key) return;
    shown.current = stage.key;
    if (ref.current) rise(ref.current.querySelectorAll(".task, .chipx"), 0, 30);
  }, [stage.key]);
  return (
    <div ref={ref} className="sd">
      <div className="sdh">
        <b>{stage.title}</b>
        <i className="tag">{stage.access === "read" ? "읽기만 해요" : "파일을 고쳐요"}</i>
        <span>{providerName(stage.provider)}가 맡아요</span>
      </div>
      <div className="tasks">
        {stage.tasks.map((t, i) => (
          <div key={i} className="task">
            <span className="n">{i + 1}</span>
            <p>{t}</p>
          </div>
        ))}
      </div>
      <div className="chips">
        {stage.skills.length ? (
          stage.skills.map((id) => (
            <span key={id} className="chipx ro">
              {skills.find((k) => k.id === id)?.name ?? id}
            </span>
          ))
        ) : (
          <span className="note">스킬 없음</span>
        )}
      </div>
    </div>
  );
}
