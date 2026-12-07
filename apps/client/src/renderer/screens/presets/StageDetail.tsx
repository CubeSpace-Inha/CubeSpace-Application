import { useEffect, useRef, useState } from "react";
import { KEYWORD_MAX, type Skill, type UsageDraft } from "@cubespace/protocol";
import { LIMITS } from "../../model/draft";
import { skillKind } from "../../model/skills";
import { stageAi } from "../../model/provider";
import { rise } from "../../parts/motion";
import { AddInput } from "./AddInput";
import { SkillPicker } from "./SkillPicker";
import { TaskRow } from "./TaskRow";

const X = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

type Edit = {
  onTask: (i: number, text: string) => void;
  onAddTask: (text: string) => boolean;
  onRemoveTask: (i: number) => void;
};

// 고른 과정의 할 일과 스킬(시안 .sd). 과정을 바꾸면 줄이 0.03초 간격으로 올라온다.
// edit가 있으면(초안) 할 일을 고치고 더하고 지울 수 있다. 스킬은 저장한 프리셋도 넣고 뺄 수 있다.
// keywords(작은 작업)면 할 일이 문장 줄이 아니라 키워드 칩이고, 더하는 칸은 키워드 글자 수에서 자른다.
// building이면 아직 만들고 있는 과정이라 빈 자리만 보인다. locked면(저장을 기다리는 중) 칸과 단추가 잠기고 스킬 넣기 목록을 닫는다.
export function StageDetail({
  stage,
  skills,
  askInstall,
  keywords = false,
  building = false,
  locked = false,
  closeKey,
  edit,
  onAddSkill,
  onRemoveSkill,
}: {
  stage: UsageDraft["stages"][number] & { provider?: string };
  skills: Skill[];
  askInstall: boolean;
  keywords?: boolean;
  building?: boolean;
  locked?: boolean;
  closeKey?: number;
  edit?: Edit;
  onAddSkill: (k: Skill, install: boolean) => Promise<void>;
  onRemoveSkill: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef(stage.key);
  // 스킬 넣기 목록은 다른 과정을 고르거나 말을 보내면(closeKey가 바뀜) 닫힌다. 스냅샷이 와도 그대로다
  const [picking, setPicking] = useState(false);
  const [at, setAt] = useState(`${stage.key}|${closeKey}`);
  if (at !== `${stage.key}|${closeKey}`) {
    setAt(`${stage.key}|${closeKey}`);
    setPicking(false);
  }
  useEffect(() => {
    if (shown.current === stage.key) return;
    shown.current = stage.key;
    if (ref.current) rise(ref.current.querySelectorAll(".task, .chipx"), 0, 30);
  }, [stage.key]);

  if (building) {
    return (
      <div ref={ref} className="sd" aria-busy="true">
        <p className="note">이 과정을 만들고 있어요.</p>
        <div className="sk" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
    );
  }
  const open = picking && !locked;
  return (
    <div ref={ref} className="sd">
      <div className="sdh">
        <b>{stage.title}</b>
        <i className="tag">{stage.access === "read" ? "읽기만 해요" : "파일을 고쳐요"}</i>
        <span>{stageAi(stage)}가 맡아요</span>
      </div>
      {keywords ? (
        <div className="chips">
          {stage.tasks.map((t, i) => (
            <span key={t} className={edit ? "chipx" : "chipx ro"}>
              {t}
              {edit && (
                <button
                  type="button"
                  className="xb"
                  aria-label={`${t} 빼기`}
                  disabled={locked}
                  onClick={() => edit.onRemoveTask(i)}
                >
                  {X}
                </button>
              )}
            </span>
          ))}
          {edit && (
            <AddInput
              label="할 일 키워드 더하기"
              placeholder="더하고 Enter"
              max={KEYWORD_MAX}
              disabled={locked}
              onAdd={edit.onAddTask}
            />
          )}
        </div>
      ) : (
        <div className="tasks">
          {stage.tasks.map((t, i) =>
            edit ? (
              <TaskRow
                key={i}
                index={i}
                text={t}
                label={stage.title}
                disabled={locked}
                onCommit={(v) => edit.onTask(i, v)}
                onRemove={() => edit.onRemoveTask(i)}
              />
            ) : (
              <div key={i} className="task">
                <span className="n">{i + 1}</span>
                <p>{t}</p>
              </div>
            ),
          )}
          {edit && (
            <div className="task">
              <span className="n">＋</span>
              <AddInput
                label={`${stage.title}에 할 일 더하기`}
                placeholder="할 일을 적고 Enter"
                max={LIMITS.task}
                disabled={locked}
                onAdd={edit.onAddTask}
              />
            </div>
          )}
        </div>
      )}
      <div className="chips">
        {stage.skills.length === 0 && <span className="note">스킬 없음</span>}
        {stage.skills.map((id) => {
          const k = skills.find((x) => x.id === id);
          return (
            <span key={id} className="chipx">
              {k?.name ?? id}
              {k &&
                (k.state === "revoked" ? (
                  <small className="warn">철회됨</small>
                ) : k.installed ? (
                  <small>{skillKind(k)}</small>
                ) : (
                  <small className="warn">설치 필요</small>
                ))}
              <button
                type="button"
                className="xb"
                aria-label={`${stage.title}에서 ${k?.name ?? id} 빼기`}
                disabled={locked}
                onClick={() => onRemoveSkill(id)}
              >
                {X}
              </button>
            </span>
          );
        })}
        <button type="button" className="addb" aria-expanded={open} disabled={locked} onClick={() => setPicking(!open)}>
          스킬 넣기
        </button>
      </div>
      {open && (
        <SkillPicker
          skills={skills.filter((k) => !stage.skills.includes(k.id) && !k.state)}
          askInstall={askInstall}
          onPick={async (k, install) => {
            await onAddSkill(k, install);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}
