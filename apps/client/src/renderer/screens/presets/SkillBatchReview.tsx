import { useLayoutEffect, useRef } from "react";
import { skillOrigin } from "../../model/skills";
import type { useSkillBatch } from "../../hooks/useSkillBatch";

export function SkillBatchReview({ batch }: { batch: ReturnType<typeof useSkillBatch> }) {
  const title = useRef<HTMLHeadingElement>(null);
  const { items, phase } = batch;
  const failed = items.filter((i) => i.status === "실패").length;
  const done = items.filter((i) => i.status === "설치됨").length;
  const heading = phase === "confirm" ? "일괄 설치 확인" : phase === "install" ? "스킬 설치 중" : "설치 결과";
  useLayoutEffect(() => {
    title.current?.focus();
  }, [phase]);
  return (
    <section className="archiveBatchReview" aria-label={heading}>
      <div className="archiveReviewHead">
        <h3 ref={title} tabIndex={-1}>
          {heading}
        </h3>
        <p aria-live="polite">
          {phase === "confirm"
            ? `선택한 스킬 ${items.length}개의 출처와 라이선스를 확인하세요.`
            : `전체 ${items.length}개 · 설치됨 ${done}개 · 실패 ${failed}개`}
        </p>
        {phase === "install" && <progress aria-label="설치 진행률" max={items.length} value={done + failed} />}
      </div>
      <ul className="archiveInstallItems">
        {items.map(({ skill, status, error }) => (
          <li key={skill.id}>
            <div>
              <b>{skill.name}</b>
              <span>{skillOrigin(skill)}</span>
              {phase === "confirm" && <small>{skill.url}</small>}
              {error && (
                <p className="archiveInstallError" aria-label={`${skill.name} 설치 오류`}>
                  {error}
                </p>
              )}
            </div>
            <strong data-state={status}>{phase === "confirm" ? skill.license || "라이선스 정보 없음" : status}</strong>
          </li>
        ))}
      </ul>
      <div className="archiveReviewActions">
        {phase === "confirm" ? (
          <>
            <button type="button" className="btn" onClick={batch.choose}>
              선택으로 돌아가기
            </button>
            <button type="button" className="btn pri" onClick={batch.confirm}>
              {items.length}개 설치 시작
            </button>
          </>
        ) : (
          phase === "result" && (
            <>
              <button type="button" className="btn" onClick={batch.reset}>
                목록으로
              </button>
              {failed > 0 && (
                <button type="button" className="btn pri" onClick={batch.retry}>
                  실패한 {failed}개 다시 시도
                </button>
              )}
            </>
          )
        )}
      </div>
    </section>
  );
}
