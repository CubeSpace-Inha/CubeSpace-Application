import { useGlide } from "../../hooks/useGlide";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Skill } from "@cubespace/protocol";
import { canInstallSkill, toggleSkillSelection, useSkillBatch } from "../../hooks/useSkillBatch";
import type { SkillPreferences } from "./SkillDetails";
import { SkillBatchReview } from "./SkillBatchReview";
import { errText } from "../../model/errText";
import { skillCategory, skillOrigin, skillPurpose } from "../../model/skills";
import { githubRepository, officialSkillSource, repositoryStars } from "../../../skillSources";
import { ArchiveBrandMark } from "./ArchiveBrandMark";
import { ArchiveFilter } from "./ArchiveFilter";
import { SkillArchiveRow } from "./SkillArchiveRow";
import { SkillCategoryIcon } from "./SkillCategoryIcon";
import { LedIcon } from "../../parts/LedIcon";
import type { useFavoriteSkills } from "../../hooks/useFavoriteSkills";
import { usePinned } from "../../hooks/usePinned";
import { Seg } from "../../parts/Seg";

import "./SkillPicker.css";

const SOURCES = [
  ["", "모든 출처", "M2 7.5 10 3l8 4.5-8 4.5zM2 11l8 4.5 8-4.5M2 14.5l8 4.5 8-4.5"],
  ["official", "공식", "m10 2 7 3v5c0 3-3 6-7 8-4-2-7-5-7-8V5zM6.5 9.5l2.3 2.3 4.7-4.6"],
  ["github", "GitHub", "GitHub"],
  ["pc", "내 PC", "M2 3.5h16v10H2zM10 14v3m-4 0h8"],
] as const;
const ACCESS = [
  ["", "모든 권한", "M3 6h14M3 14h14M7 3.5v5M13 11.5v5"],
  [
    "read",
    "읽기 전용",
    "M1.5 10s3.2-5.5 8.5-5.5 8.5 5.5 8.5 5.5-3.2 5.5-8.5 5.5S1.5 10 1.5 10Zm11 0a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z",
  ],
  ["write", "읽기·쓰기", "m4 12 9-9 4 4-9 9-5 1zM11 5l4 4"],
] as const;

// 용도마다 처음 보이는 스킬 수. 나머지는 더보기로 펼친다
const SHELF_SIZE = 5;
// 왼쪽 용도 메뉴에 처음 보이는 용도 수(모든 용도 · 고정한 용도는 따로)
const MENU_SIZE = 5;

const FILTERS = [
  ["all", "전체"],
  ["installed", "설치됨"],
  ["missing", "설치 필요"],
] as const;

export function SkillPicker({
  reactions,
  destination,
  linked = [],
  readOnlyStage,
  canAdd = true,
  skills,
  askInstall,
  blocked,
  onBlock,
  onApply,
  onInstall,
  onDismiss,
}: {
  reactions: ReturnType<typeof useFavoriteSkills>;
  destination: ReactNode;
  linked?: string[];
  readOnlyStage: boolean;
  canAdd?: boolean;
  skills: Skill[];
  askInstall: boolean;
  onInstall: (id: string) => Promise<void>;
  blocked: string[];
  onBlock: (id: string, blocked: boolean) => Promise<void>;
  onApply: (skills: Skill[], install: boolean, instructions: string[]) => Promise<void>;
  onDismiss: () => void;
}) {
  const categoryList = useRef<HTMLDivElement>(null);
  useGlide(categoryList, '.archiveCategoryChoice[aria-pressed="true"]');
  const dialog = useRef<HTMLDialogElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const usableSkills = skills.filter((k) => !blocked.includes(k.id));
  const batch = useSkillBatch(usableSkills, askInstall, onInstall);
  const { favorites, toggle: toggleFavorite, counts } = reactions;
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const { pinned, toggle: togglePin } = usePinned("cs-pinned-skills");
  const { pinned: pinnedMenu, toggle: toggleMenuPin } = usePinned("cs-pinned-categories");
  const [menuOpen, setMenuOpen] = useState(false);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [attachIds, setAttachIds] = useState<string[]>([]);
  const [preferences, setPreferences] = useState<Record<string, SkillPreferences>>({});
  const [ask, setAsk] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const attaching = batch.phase === "browse";
  const eligible = (k: Skill) => !blocked.includes(k.id) && (attaching ? !linked.includes(k.id) : canInstallSkill(k));
  const selection = attaching ? skills.filter((k) => attachIds.includes(k.id) && eligible(k)) : batch.selected;
  const missing = selection.filter(canInstallSkill);
  function toggleSelection(choices: Skill[]) {
    if (!attaching) return batch.toggle(choices);
    const ids = choices.filter(eligible).map((k) => k.id);
    setAttachIds((current) => toggleSkillSelection(current, ids));
    setError("");
  }
  async function apply(install: boolean) {
    if (running.current || !canAdd || !selection.length) return;
    running.current = true;
    setApplying(true);
    setError("");
    try {
      const instructions = selection.flatMap((skill) => {
        const prefs = preferences[skill.id];
        if (!prefs) return [];
        return [prefs.option && `${skill.name} · ${prefs.option}`, prefs.note].filter(Boolean);
      });
      await onApply(selection, install, instructions);
    } catch (e) {
      setError(errText(e));
      setAsk(false);
    } finally {
      running.current = false;
      setApplying(false);
    }
  }
  async function changeBlock(k: Skill) {
    const block = !blocked.includes(k.id);
    try {
      await onBlock(k.id, block);
      if (block) {
        setAttachIds((ids) => ids.filter((id) => id !== k.id));
        toggleFavorite(k.id, false);
      }
    } catch (e) {
      setError(errText(e));
    }
  }
  const batchReview = batch.phase === "confirm" || batch.phase === "install" || batch.phase === "result";
  const busy = applying || batch.phase === "install";
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const [category, setCategory] = useState("");
  const [source, setSource] = useState("");
  const [access, setAccess] = useState("");
  const [company, setCompany] = useState("");
  const [minStars, setMinStars] = useState("");
  let largestRepo = 0;
  const companies = new Set<string>();
  const totals = new Map<string, number>();
  let matching = 0;
  const groups = new Map<string, Skill[]>();
  const pinnedRows: Skill[] = [];
  const nameCounts = new Map<string, number>();
  let count = 0;
  for (const k of skills) {
    nameCounts.set(k.name, (nameCounts.get(k.name) ?? 0) + 1);
    const group = skillCategory(k);
    if (!totals.has(group)) totals.set(group, 0);
    const publisher = k.source === "list" ? officialSkillSource(k.url)?.company : undefined;
    const repo = k.source === "list" ? githubRepository(k.url) : undefined;
    const stars = repositoryStars(repo) ?? 0;
    largestRepo = Math.max(largestRepo, stars);
    if (publisher) companies.add(publisher);
    const origin = skillOrigin(k);
    if (source === "official" && (!publisher || (company && publisher !== company))) continue;
    if (source === "github" && (!repo || stars < Number(minStars))) continue;
    if (source === "pc" && k.source !== "pc") continue;
    if (onlyFavorites && !favorites.has(k.id)) continue;
    if (access && k.access !== access) continue;
    if (filter !== "all" && k.installed !== (filter === "installed")) continue;
    // 목록 스킬의 desc는 화면에 안 보이는 판정문이라 검색에서도 뺀다
    const searchable = [
      k.title,
      k.name,
      skillPurpose(k),
      k.when,
      k.source === "pc" ? k.desc : "",
      group,
      origin,
      publisher ? `${publisher} 공식 저장소` : "",
    ]
      .join(" ")
      .toLowerCase();
    if (!terms.every((word) => searchable.includes(word))) continue;
    matching++;
    totals.set(group, (totals.get(group) ?? 0) + 1);
    if (category && group !== category) continue;
    count++;
    if (pinned.has(k.id)) {
      pinnedRows.push(k);
      continue;
    }
    const rows = groups.get(group) ?? [];
    rows.push(k);
    groups.set(group, rows);
  }

  const categories = [...totals.keys()].sort((a, b) => a.localeCompare(b, "ko"));

  const starLimit = Math.max(10000, Math.ceil(largestRepo / 10000) * 10000);
  const choices = ["", ...categories];
  const menuOrder = [...categories.filter((c) => pinnedMenu.has(c)), ...categories.filter((c) => !pinnedMenu.has(c))];
  const menuLimit = Math.max(MENU_SIZE, pinnedMenu.size);
  // 접혀도 고른 용도는 남겨 둔다
  const menu = menuOpen ? menuOrder : menuOrder.filter((c, i) => i < menuLimit || c === category);
  const menuHidden = menuOrder.length - menu.length;
  // 조건(용도 · 출처 · 권한 · 회사 · 별 · 설치 상태 · 좋아요 · 검색)이 바뀌면 새 목록은 맨 위에서 시작한다(#48)
  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (results.current) results.current.scrollTop = 0;
  }, [category, source, access, company, minStars, filter, onlyFavorites, query]);
  const hasFilters = Boolean(onlyFavorites || query || category || source || access || filter !== "all");
  function clearFilters() {
    setOnlyFavorites(false);
    setQuery("");
    setCategory("");
    setSource("");
    setCompany("");
    setMinStars("");
    setAccess("");
    setFilter("all");
    search.current?.focus();
  }

  const visibleEligible = [...pinnedRows, ...[...groups.values()].flat()].filter(eligible);
  const selectedIds = new Set(selection.map((k) => k.id));
  const allSelected = visibleEligible.length > 0 && visibleEligible.every((k) => selectedIds.has(k.id));

  function row(k: Skill) {
    return (
      <SkillArchiveRow
        key={k.id}
        skill={k}
        sameName={nameCounts.get(k.name)! > 1}
        selected={selectedIds.has(k.id)}
        onSelect={() => toggleSelection([k])}
        preferences={preferences[k.id]}
        onChoose={
          attaching && eligible(k) && !busy
            ? (prefs) => {
                setPreferences((current) => ({ ...current, [k.id]: prefs }));
                if (!selectedIds.has(k.id)) toggleSelection([k]);
              }
            : undefined
        }
        selectionDisabled={!eligible(k) || busy}
        likeCount={counts ? (counts[k.id] ?? 0) : null}
        favorite={!blocked.includes(k.id) && favorites.has(k.id)}
        blocked={blocked.includes(k.id)}
        onBlock={() => void changeBlock(k)}
        onFavorite={() => toggleFavorite(k.id)}
        linked={linked.includes(k.id)}
        pinned={pinned.has(k.id)}
        onPin={() => togglePin(k.id)}
      />
    );
  }

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    if (ask) dialog.current?.querySelector<HTMLButtonElement>(".archiveApplyReview .ghost")?.focus();
    else if (!batchReview) search.current?.focus();
  }, [ask, batchReview, attaching]);

  return (
    <dialog
      ref={dialog}
      className="skillLibrary"
      aria-label="스킬 아카이브"
      onCancel={(event) => {
        event.preventDefault();
        if (busy) return;
        if (ask) setAsk(false);
        else if (batch.phase === "confirm") batch.choose();
        else if (batch.phase !== "browse") batch.reset();
        else onDismiss();
      }}
    >
      <header className="skillLibraryHead">
        <h2>스킬 아카이브</h2>
        {!ask && !batchReview && (
          <label className="archiveSearchBox">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="m13 13 4 4" />
            </svg>
            <input
              ref={search}
              className="skillSearch"
              type="search"
              aria-label="스킬 검색"
              placeholder="이름이나 용도로 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        )}
        {!ask && attaching && (
          <button
            type="button"
            className="btn archiveBatchStart"
            disabled={busy || !usableSkills.some(canInstallSkill)}
            onClick={batch.choose}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4" />
            </svg>
            일괄 설치
          </button>
        )}
        <button type="button" className="archiveClose" aria-label="닫기" disabled={busy} onClick={onDismiss}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      </header>
      {ask ? (
        <section className="archiveBatchReview archiveApplyReview" role="dialog" aria-label="스킬 받기">
          <div className="archiveReviewHead">
            <h3>설치가 필요한 스킬 {missing.length}개</h3>
            <p>{selection.length}개를 과정에 적용합니다. 아래 스킬은 설치한 뒤 사용할 수 있어요.</p>
          </div>
          <ul className="archiveInstallItems">
            {missing.map((k) => (
              <li key={k.id}>
                <div>
                  <b>{k.name}</b>
                  <span>{skillOrigin(k)}</span>
                  <small>{k.url}</small>
                </div>
                <strong>{k.license || "라이선스 정보 없음"}</strong>
              </li>
            ))}
          </ul>
          <div className="archiveReviewActions">
            <button type="button" className="btn ghost" disabled={busy} onClick={() => setAsk(false)}>
              선택으로 돌아가기
            </button>
            <button type="button" className="btn" disabled={busy || !canAdd} onClick={() => void apply(false)}>
              설치 없이 적용
            </button>
            <button type="button" className="btn pri" disabled={busy || !canAdd} onClick={() => void apply(true)}>
              {busy ? "설치 중…" : "설치하고 적용"}
            </button>
          </div>
        </section>
      ) : batchReview ? (
        <SkillBatchReview batch={batch} />
      ) : (
        <>
          {batch.phase === "browse" && (
            <div className="archiveLocationBar">
              <fieldset className="archiveDestination" disabled={busy} aria-label="스킬을 담을 위치">
                {destination}
              </fieldset>
            </div>
          )}
          <div className="archiveBody">
            <aside className="archiveSidebar" aria-label="스킬 탐색">
              <div className="archiveCategories" role="group" aria-label="용도 분류">
                <h3>용도별로 찾기</h3>
                <div className="archiveCategoryList" ref={categoryList}>
                  {["", ...menu].map((c) => (
                    <div key={c} className="archiveCategoryItem">
                      <button
                        type="button"
                        className="archiveCategoryChoice"
                        aria-pressed={category === c}
                        onClick={() => setCategory(c)}
                      >
                        <SkillCategoryIcon category={c} />
                        <span>{c || "모든 용도"}</span>
                        <small>{c ? (totals.get(c) ?? 0) : matching}</small>
                      </button>
                      {c && (
                        <button
                          type="button"
                          className="archivePin archiveCategoryPin"
                          aria-label={`${c} 메뉴 고정`}
                          aria-pressed={pinnedMenu.has(c)}
                          title={pinnedMenu.has(c) ? "고정 풀기" : "메뉴 맨 위에 고정"}
                          onClick={() => toggleMenuPin(c)}
                        >
                          <svg viewBox="0 0 20 20" aria-hidden="true">
                            <path d="M7 2.5h6M8 2.5v5L5 11h10l-3-3.5v-5M10 11v6.5" />
                          </svg>
                        </button>
                      )}
                    </div>
                  ))}
                  {(menuOpen || menuHidden > 0) && (
                    <button
                      type="button"
                      className="archiveCategoryMore"
                      aria-label={menuOpen ? "용도 접기" : `용도 더보기 ${menuHidden}개`}
                      aria-expanded={menuOpen}
                      onClick={() => setMenuOpen(!menuOpen)}
                    >
                      <span className="archiveMark" aria-hidden="true">
                        <svg viewBox="0 0 20 20">
                          <path d="m6 8 4 4 4-4" />
                        </svg>
                      </span>
                      <span>{menuOpen ? "접기" : "더보기"}</span>
                      {!menuOpen && <small>{menuHidden}</small>}
                    </button>
                  )}
                </div>
                <label className="archiveMobileCategory">
                  용도 선택
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {choices.map((c) => (
                      <option value={c} key={c}>
                        {c || "모든 용도"} ({c ? (totals.get(c) ?? 0) : matching})
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="archiveFilterToggle"
                  type="button"
                  aria-expanded={filtersOpen}
                  aria-controls="archive-filter-options"
                  onClick={() => setFiltersOpen(!filtersOpen)}
                >
                  필터{(source || access) && <small>{Number(!!source) + Number(!!access)}</small>}
                </button>
              </div>
              <div id="archive-filter-options" className="archiveFilters" data-expanded={filtersOpen}>
                <ArchiveFilter label="출처" options={SOURCES} value={source} onChange={setSource}>
                  {source === "official" && (
                    <fieldset className="archiveSubfilter">
                      <legend>회사</legend>
                      <div className="archiveCompanyList">
                        {["", ...[...companies].sort()].map((name) => (
                          <button
                            type="button"
                            key={name}
                            aria-pressed={company === name}
                            onClick={() => setCompany(name)}
                          >
                            {name ? (
                              <ArchiveBrandMark brand={name} />
                            ) : (
                              <span className="archiveAllCompanies" aria-hidden="true">
                                ◎
                              </span>
                            )}
                            {name || "전체 회사"}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  {source === "github" && (
                    <fieldset className="archiveSubfilter">
                      <legend>저장소 스타</legend>
                      <div className="archiveStarValue">
                        <span aria-hidden="true">★</span>
                        <input
                          type="number"
                          aria-label="최소 스타 직접 입력"
                          min="0"
                          max={starLimit}
                          step="1"
                          placeholder="0"
                          value={minStars}
                          onChange={(e) =>
                            setMinStars(
                              e.target.value === ""
                                ? ""
                                : String(Math.min(starLimit, Math.max(0, Math.floor(e.target.valueAsNumber || 0)))),
                            )
                          }
                        />
                        이상
                      </div>
                      <input
                        className="archiveStarRange"
                        type="range"
                        min={0}
                        max={starLimit}
                        step={1}
                        value={Number(minStars)}
                        aria-label="최소 스타 수"
                        aria-valuetext={
                          Number(minStars) ? `${Number(minStars).toLocaleString("ko-KR")}개 이상` : "전체"
                        }
                        onChange={(e) => setMinStars(e.target.value)}
                      />
                      <div className="archiveRangeLimits" aria-hidden="true">
                        <span>0</span>
                        <span>{starLimit.toLocaleString("ko-KR")}</span>
                      </div>
                    </fieldset>
                  )}
                </ArchiveFilter>
                <ArchiveFilter label="파일 권한" options={ACCESS} value={access} onChange={setAccess} />
              </div>
            </aside>
            <div className="archiveCatalog">
              <div className="archiveSummary">
                <div className="archiveBrowseTitle">
                  <h3>{category || "전체 스킬"}</h3>
                  <span aria-live="polite">{count}개</span>
                </div>
                <button
                  type="button"
                  className="archiveFavoriteFilter"
                  aria-label="즐겨찾기만 보기"
                  aria-pressed={onlyFavorites}
                  onClick={() => setOnlyFavorites(!onlyFavorites)}
                >
                  <LedIcon name="thumbUp" size={16} /> 즐겨찾기
                </button>
                <Seg label="설치 상태" options={FILTERS} value={filter} onChange={setFilter} />
                {hasFilters && (
                  <button type="button" className="archiveReset" aria-label="검색 조건 초기화" onClick={clearFilters}>
                    초기화
                  </button>
                )}
              </div>
              <div className="skillResults" ref={results} tabIndex={0} role="group" aria-label="넣을 스킬">
                {count === 0 && (
                  <p className="note">
                    {onlyFavorites && !favorites.size
                      ? "좋아요를 누른 스킬이 여기에 표시돼요."
                      : skills.length
                        ? "조건에 맞는 스킬이 없어요."
                        : "넣을 수 있는 스킬이 더 없어요."}
                  </p>
                )}
                {pinnedRows.length > 0 && (
                  <section className="skillShelf" aria-label="고정한 스킬">
                    <h3>
                      고정한 스킬
                      <small>{pinnedRows.length}</small>
                    </h3>
                    {pinnedRows.map(row)}
                  </section>
                )}
                {categories
                  .filter((c) => groups.has(c))
                  .map((c) => {
                    const rows = groups.get(c)!;
                    const open = expanded.includes(c);
                    return (
                      <section key={c} className="skillShelf" aria-label={c}>
                        {!category && (
                          <h3>
                            <SkillCategoryIcon category={c} />
                            {c}
                            <small>{rows.length}</small>
                          </h3>
                        )}
                        {(open ? rows : rows.slice(0, SHELF_SIZE)).map(row)}
                        {rows.length > SHELF_SIZE && (
                          <button
                            type="button"
                            className="archiveShelfMore"
                            aria-expanded={open}
                            onClick={() => setExpanded((list) => (open ? list.filter((x) => x !== c) : [...list, c]))}
                          >
                            {open ? "접기" : `더보기 ${rows.length - SHELF_SIZE}개`}
                          </button>
                        )}
                      </section>
                    );
                  })}
              </div>
            </div>
          </div>
          {(attaching || batch.phase === "select") && (
            <div
              className="archiveBatchBar"
              role="group"
              aria-label={attaching ? "과정에 여러 스킬 담기" : "선택한 스킬 일괄 설치"}
            >
              <strong aria-live="polite">{selection.length}개 선택</strong>
              <button
                type="button"
                className="btn sm"
                disabled={!visibleEligible.length}
                onClick={() => toggleSelection(visibleEligible)}
              >
                {allSelected ? "검색 결과 선택 해제" : "검색 결과 전체 선택"}
              </button>
              {attaching && selection.length > 0 && (
                <div className="archiveBasket" aria-label="담긴 스킬">
                  {selection.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      aria-label={`${k.name} 담기 취소`}
                      onClick={() => toggleSelection([k])}
                    >
                      {k.name} ×
                    </button>
                  ))}
                </div>
              )}
              {attaching && readOnlyStage && selection.some((k) => k.access === "write") && (
                <span className="archiveInstallHint">
                  쓰기 스킬을 사용하려면 확정 전에 과정의 파일 권한을 바꾸세요.
                </span>
              )}
              <div className="archiveBarActions">
                <button
                  type="button"
                  className="btn sm ghost"
                  onClick={attaching ? () => setAttachIds([]) : batch.reset}
                >
                  취소
                </button>
                <button
                  type="button"
                  className="btn pri"
                  disabled={!selection.length || (attaching && !canAdd)}
                  onClick={attaching ? () => (missing.length ? setAsk(true) : void apply(false)) : batch.prepare}
                >
                  {attaching ? "적용" : `선택한 ${selection.length}개 설치`}
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {error && (
        <p className="note" role="alert">
          {error}
        </p>
      )}
    </dialog>
  );
}
