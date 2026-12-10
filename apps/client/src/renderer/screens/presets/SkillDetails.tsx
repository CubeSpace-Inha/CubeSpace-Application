import { useLayoutEffect, useRef, useState } from "react";
import { TASK_MAX, type Skill } from "@cubespace/protocol";
import { catalogSkillSource, githubRepository, repositoryStars } from "../../../skillSources";
import { skillCategory, skillOrigin } from "../../model/skills";
import { SkillCategoryIcon } from "./SkillCategoryIcon";

export type SkillPreferences = { option: string; note: string };

export function SkillDetails({
  skill,
  preferences,
  onChoose,
  onDismiss,
}: {
  skill: Skill;
  preferences?: SkillPreferences;
  onChoose?: (prefs: SkillPreferences) => void;
  onDismiss: () => void;
}) {
  const [option, setOption] = useState(preferences?.option ?? "");
  const [note, setNote] = useState(preferences?.note ?? "");
  const dialog = useRef<HTMLDialogElement>(null);
  const category = skillCategory(skill);
  const source = skill.source === "list" ? catalogSkillSource(skill.url) : undefined;
  const stars = skill.source === "list" ? repositoryStars(githubRepository(skill.url)) : undefined;
  const purpose = skill.purpose || skill.title || skill.desc;

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="archiveDetails"
      aria-label={`${skill.name} 상세 정보`}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onDismiss();
      }}
    >
      <header>
        <span className="archiveDetailCategory">
          <SkillCategoryIcon category={category} />
          {category}
        </span>
        <button type="button" className="archiveClose" aria-label="상세 닫기" onClick={onDismiss}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      </header>
      <div className="archiveDetailBody">
        <h2>{skill.name}</h2>
        <h3 className="archiveDetailLabel">하는 일</h3>
        <p className="archiveDetailPurpose">{purpose || "등록된 설명이 없어요."}</p>
        {skill.when && (
          <>
            <h3 className="archiveDetailLabel">언제 쓰나</h3>
            <p className="archiveDetailPurpose">{skill.when}</p>
          </>
        )}
        {skill.example && (
          <div className="archiveExample">
            <h3>요청 예시</h3>
            <blockquote>{skill.example}</blockquote>
          </div>
        )}
        {skill.options?.length ? (
          <fieldset className="archiveDetailPrefs">
            <legend>세부 작업</legend>
            {onChoose ? (
              <div className="archiveFilterChips">
                {["", ...skill.options].map((item) => (
                  <button type="button" key={item} aria-pressed={option === item} onClick={() => setOption(item)}>
                    {item || "기본"}
                  </button>
                ))}
              </div>
            ) : (
              <p>{skill.options.join(" · ")}</p>
            )}
          </fieldset>
        ) : null}
        {onChoose && (
          <div className="archiveDetailPrefs">
            <label>
              내 지침
              <input
                value={note}
                maxLength={TASK_MAX}
                onChange={(e) => setNote(e.target.value)}
                placeholder="이 과정에서 사용할 지침 (선택)"
              />
            </label>
            <button type="button" className="btn" onClick={() => onChoose({ option, note: note.trim() })}>
              선택에 담기
            </button>
          </div>
        )}
        <dl className="archiveUsageFacts">
          <div>
            <dt>파일 접근</dt>
            <dd>{skill.access === "read" ? "읽기만 가능" : "읽기와 수정 가능"}</dd>
          </div>
          <div>
            <dt>설치 상태</dt>
            <dd className="archiveStatus" data-installed={skill.installed}>
              {skill.source === "pc" ? "설치됨 · 검증 안 됨" : skill.installed ? "설치됨" : "설치 필요"}
            </dd>
          </div>
        </dl>
        <details className="archiveMore" open>
          <summary>상세 설명과 출처</summary>
          {skill.source === "pc" && skill.desc && skill.desc !== purpose && <p>{skill.desc}</p>}
          <dl>
            <dt>출처</dt>
            <dd>{skillOrigin(skill)}</dd>
            {source?.company && (
              <>
                <dt>공식 배포자</dt>
                <dd>{source.company}</dd>
              </>
            )}
            <dt>라이선스</dt>
            <dd>{skill.license || "정보 없음"}</dd>
            {stars !== undefined && (
              <>
                <dt>저장소 스타</dt>
                <dd>
                  ★ {stars.toLocaleString("ko-KR")}
                  {source && ` · ${source.checked} 확인`}
                </dd>
              </>
            )}
          </dl>
        </details>
        {source && (
          <a className="archiveOriginal" href={source.documentUrl} target="_blank" rel="noopener noreferrer">
            스킬 원문 보기 <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </dialog>
  );
}
