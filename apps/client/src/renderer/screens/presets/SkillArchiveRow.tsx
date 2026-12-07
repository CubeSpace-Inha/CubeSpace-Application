import { useId, useState } from "react";
import type { Skill } from "@cubespace/protocol";
import { ArchiveBrandMark } from "./ArchiveBrandMark";
import { catalogSkillSource, githubRepository, repositoryStars } from "../../../skillSources";
import { SkillDetails, type SkillPreferences } from "./SkillDetails";
import { skillCategory, skillOrigin } from "../../model/skills";
import { LedIcon } from "../../parts/LedIcon";
import { SkillCategoryIcon } from "./SkillCategoryIcon";

export function SkillArchiveRow({
  skill,
  linked,
  sameName,
  blocked,
  onBlock,
  selected,
  likeCount,
  favorite,
  onFavorite,
  selectionDisabled,
  onSelect,
  preferences,
  onChoose,
}: {
  skill: Skill;
  linked: boolean;
  sameName: boolean;
  blocked: boolean;
  onBlock: () => void;
  selected: boolean;
  likeCount: number | null;
  favorite: boolean;
  onFavorite: () => void;
  selectionDisabled: boolean;
  onSelect: () => void;
  preferences?: SkillPreferences;
  onChoose?: (prefs: SkillPreferences) => void;
}) {
  const source = skill.source === "list" ? catalogSkillSource(skill.url) : undefined;
  const stars = skill.source === "list" ? repositoryStars(githubRepository(skill.url)) : undefined;
  const origin = skillOrigin(skill);
  const label = sameName ? `${skill.name} (${origin})` : skill.name;
  const pickId = useId();
  const [open, setOpen] = useState(false);
  return (
    <article className="archiveEntry" data-selected={selected || undefined} data-disliked={blocked || undefined}>
      <div className="archiveCardBody">
        <label className="archivePick">
          <span className="archiveCardHeading">
            <SkillCategoryIcon category={skillCategory(skill)} />
            <span className="archiveTitleViewport" title={skill.name}>
              <b className="skillResultTitle">{skill.name}</b>
            </span>
          </span>
          <span className="skillDesc">
            {skill.purpose || skill.title || skill.desc || "등록된 용도 설명이 없어요."}
          </span>
          {(linked || sameName) && (
            <small className="skillMeta">{[sameName && origin, linked && "연결됨"].filter(Boolean).join(" · ")}</small>
          )}
          <input
            id={pickId}
            className="sr-only"
            type="checkbox"
            aria-label={`${label} 선택`}
            checked={selected}
            disabled={blocked || selectionDisabled}
            onChange={onSelect}
          />
        </label>
        <button
          type="button"
          className="archiveDetailButton"
          aria-label={`${label} 상세 보기`}
          aria-haspopup="dialog"
          disabled={blocked}
          title="상세 보기"
          onClick={() => setOpen(true)}
        >
          <LedIcon name="right" size={16} />
        </button>
      </div>
      {open && !blocked && (
        <SkillDetails
          skill={skill}
          preferences={preferences}
          onChoose={
            onChoose &&
            ((prefs) => {
              onChoose(prefs);
              setOpen(false);
            })
          }
          onDismiss={() => setOpen(false)}
        />
      )}
      <footer className="archiveCardFooter">
        <label htmlFor={pickId} className="archiveRowSource">
          {stars !== undefined ? (
            <span title="GitHub 저장소 스타">
              <span className="archiveStarGlyph" aria-hidden="true">
                ★
              </span>
              <span className="sr-only">저장소 스타 </span>
              {stars.toLocaleString("ko-KR")}
            </span>
          ) : (
            <span>{skill.source === "pc" ? "내 PC" : "스타 미확인"}</span>
          )}
          {source?.company && <ArchiveBrandMark brand={source.company} label={`${source.company} 공식 저장소`} />}
        </label>
        <div className="archiveReactions">
          <button
            type="button"
            className="archiveLike"
            aria-label={`${label} 즐겨찾기`}
            aria-pressed={favorite}
            disabled={blocked}
            aria-describedby={skill.source === "list" ? pickId + "-likes" : undefined}
            title={
              skill.source === "pc"
                ? "이 기기의 즐겨찾기"
                : likeCount === null
                  ? "좋아요 · 서버 집계 연결 대기"
                  : `좋아요 ${likeCount.toLocaleString("ko-KR")}개`
            }
            onClick={onFavorite}
          >
            <LedIcon name="thumbUp" size={16} />
            {skill.source === "list" && (
              <span
                className="archiveLikeCount"
                id={pickId + "-likes"}
                aria-label={likeCount === null ? "좋아요 수 확인 대기" : `좋아요 ${likeCount}개`}
              >
                {likeCount?.toLocaleString("ko-KR") ?? "—"}
              </span>
            )}
          </button>
          <button
            type="button"
            className="archiveDislike"
            aria-label={`${label} 싫어요`}
            aria-pressed={blocked}
            title={blocked ? "싫어요 취소" : "싫어요"}
            onClick={onBlock}
          >
            <LedIcon name="thumbDown" size={16} />
          </button>
        </div>
      </footer>
    </article>
  );
}
