import { useLayoutEffect, useRef, useState } from "react";
import { TASK_MAX, type Skill } from "@cubespace/protocol";
import { catalogSkillSource, githubRepository, repositoryStars, skillDocumentUrl } from "../../../skillSources";
import { skillCategory, skillOrigin, skillPurpose } from "../../model/skills";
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
  const documentUrl = skill.source === "list" ? skillDocumentUrl(skill.url) : undefined;
  const stars = skill.source === "list" ? repositoryStars(githubRepository(skill.url)) : undefined;
  const purpose = skillPurpose(skill);
  const sections = [
    { key: "features", title: "할 수 있는 일", items: skill.features },
    { key: "strengths", title: "좋은 점", items: skill.strengths },
    { key: "limitations", title: "알아둘 점", items: skill.limitations },
  ];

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
        <SkillCategoryIcon category={category} />
        <div className="archiveDetailTitle">
          <h2>{skill.name}</h2>
          <span className="archiveDetailCategory">{category}</span>
        </div>
        <button type="button" className="archiveClose" aria-label="상세 닫기" onClick={onDismiss}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      </header>
      <div className="archiveDetailBody">
        <p className="archiveDetailPurpose">{purpose || "등록된 설명이 없어요."}</p>
        {skill.when && (
          <div className="archiveWhen">
            <h3>이럴 때 써요</h3>
            <p>{skill.when}</p>
          </div>
        )}
        {sections.map(({ key, title, items }) =>
          items?.length ? (
            <section key={key} className="archiveSection" data-kind={key}>
              <h3>{title}</h3>
              <ul>
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null,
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
        <div className="archiveFactChips">
          <span>파일 접근: {skill.access === "read" ? "읽기만 가능" : "읽기와 수정 가능"}</span>
          <span className="archiveStatus" data-installed={skill.installed}>
            설치 상태: {skill.source === "pc" ? "설치됨 · 검증 안 됨" : skill.installed ? "설치됨" : "설치 필요"}
          </span>
          <span>라이선스: {skill.license || "정보 없음"}</span>
          {stars !== undefined && <span>★ {stars.toLocaleString("ko-KR")}</span>}
        </div>
        {skill.source === "pc" && skill.desc && skill.desc !== purpose && (
          <p className="archiveDetailDesc">{skill.desc}</p>
        )}
        <div className="archiveSourceLine">
          <span>
            {[
              skillOrigin(skill),
              source?.company,
              stars !== undefined && source ? `스타 ${source.checked} 확인` : undefined,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {documentUrl && (
            <a href={documentUrl} target="_blank" rel="noopener noreferrer">
              원문 보기 <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
      </div>
    </dialog>
  );
}
