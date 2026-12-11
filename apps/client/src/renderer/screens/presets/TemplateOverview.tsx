import { useRef, useState } from "react";
import { useOutletContext } from "react-router";
import type { AiTemplate } from "@cubespace/protocol";
import type { LayoutContext } from "../../layout/AppLayout";
import { frameLabel } from "../../model/presets";
import { useAiModels } from "../../hooks/useAiModels";
import { PresetWorkSettings } from "./PresetWorkSettings";
import { StagePipe } from "./StagePipe";

export function TemplateOverview({ template }: { template: AiTemplate }) {
  const { api, snapshot } = useOutletContext<LayoutContext>();
  const { models } = useAiModels(api);
  const [index, setIndex] = useState(0);
  const stages = useRef<HTMLOListElement>(null);
  return (
    <div className="templateOverview">
      <header>
        <small>
          {frameLabel(snapshot.frames, template.frame)} · {template.stages.length}단계
        </small>
        <h3>{template.name || "이름 없는 초안"}</h3>
        {template.purpose && <p>{template.purpose}</p>}
      </header>
      {template.priorities.length > 0 && (
        <section>
          <h4>우선순위</h4>
          <ul>
            {template.priorities.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </section>
      )}
      <PresetWorkSettings value={template.runSettings} />
      <section aria-label="단계별 지시">
        <h4>작업 과정</h4>
        <StagePipe
          stages={template.stages}
          index={index}
          models={models}
          base={template.runSettings}
          onPick={(i) => {
            setIndex(i);
            stages.current?.children[i]?.scrollIntoView?.({ block: "nearest" });
          }}
        />
        <ol className="templateStages" ref={stages}>
          {template.stages.map((stage, i) => (
            <li key={stage.key}>
              <div className="templateStageHead">
                <span aria-hidden="true">{i + 1}</span>
                <h5>{stage.title || "제목 없는 단계"}</h5>
                <small>{template.runSettings?.readOnly || stage.access === "read" ? "읽기 전용" : "파일 수정"}</small>
              </div>
              {stage.tasks.length ? (
                <ul>
                  {stage.tasks.map((task, n) => (
                    <li key={n}>{task}</li>
                  ))}
                </ul>
              ) : (
                <p>저장된 지시 문장이 없어요.</p>
              )}
              {stage.skills.length > 0 && (
                <div className="templateSkillList">
                  <strong>연결 스킬</strong>
                  {stage.skills.map((id) => (
                    <span key={id}>{snapshot.skills.find((skill) => skill.id === id)?.name ?? id}</span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
