import { useState } from "react";
import { SCENES, type Snapshot } from "@cubespace/protocol";
import { appKeys, defaultAppPic, itemState, picOf, type LedPick } from "../../model/ledList";
import { ledCatalog } from "../../model/ledCatalog";
import { scenePreview } from "../../model/scenePreview";
import { Seg } from "../../parts/Seg";
import { LedTile } from "./LedTile";

export function LedList({
  s,
  pick,
  onPick,
  onResend,
}: {
  s: Snapshot;
  pick: LedPick;
  onPick: (p: LedPick) => void;
  onResend: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [lastKind, setLastKind] = useState(pick.kind);
  // 편집 중 이동을 취소하면 검색도 유지한다. 실제로 탭이 바뀐 때만 초기화한다.
  if (lastKind !== pick.kind) {
    setLastKind(pick.kind);
    setQuery("");
    setFilter("");
  }
  const apps = appKeys(s);
  const { groups, results } = ledCatalog(pick.kind, apps, query, filter);
  const isScene = pick.kind === "scene";
  const changed = SCENES.filter((x) => s.led.scenes[x.scene]).length;
  const tabs = [
    ["scene", "상호작용", SCENES.length],
    ["app", "앱 아이콘", apps.length],
  ] as const;
  const changeTab = (kind: LedPick["kind"]) => {
    if (kind !== pick.kind) {
      const first = ledCatalog(kind, apps, "", "").results[0]?.items[0];
      if (first) onPick(first.pick);
    }
  };

  return (
    <nav className="ledList" aria-label="LED 목록">
      <div className="ledTabs">
        <Seg label="LED 종류" options={tabs} value={pick.kind} onChange={changeTab} />
        <p className="ledSummary" aria-live="polite">
          {query || filter
            ? `검색 결과 ${results.reduce((n, r) => n + r.items.length, 0)}개`
            : isScene
              ? `${SCENES.length}개 중 ${changed}개를 바꿨어요.`
              : `용도 ${groups.length}개`}
        </p>
      </div>
      <div className="ledFilters">
        <input
          type="search"
          aria-label={isScene ? "상호작용 검색" : "앱 아이콘 검색"}
          placeholder={isScene ? "표정 이름, 동작 검색" : "앱 이름, 용도 검색"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select aria-label="용도 선택" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">{isScene ? "모든 동작" : "모든 용도"}</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </div>
      <div className="ledGroups">
        {results.map(({ group, items }) => (
          <section key={group} aria-label={group}>
            <h3>
              {group}
              <span>{items.length}개</span>
            </h3>
            <div className="ledTiles">
              {items.map(({ name, pick: item }) => {
                const own = picOf(s, item);
                const selected =
                  item.kind === "scene"
                    ? pick.kind === "scene" && item.scene === pick.scene
                    : pick.kind === "app" && item.app === pick.app;
                return (
                  <LedTile
                    key={name}
                    name={name}
                    pic={
                      own ??
                      (item.kind === "scene"
                        ? (scenePreview(item.scene)?.thumbnail ?? null)
                        : defaultAppPic(item.app, s))
                    }
                    hasPic={!!own}
                    state={itemState(s, item)}
                    selected={selected}
                    onClick={() => onPick(item)}
                  />
                );
              })}
            </div>
          </section>
        ))}
        {!results.length && (
          <div className="ledEmpty">
            <p>검색 결과가 없어요.</p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilter("");
              }}
            >
              필터 초기화
            </button>
          </div>
        )}
      </div>
      {isScene && (
        <footer className="ledResend">
          <button type="button" className="ledResendBtn" onClick={onResend}>
            모든 큐브에 다시 올리기
          </button>
        </footer>
      )}
    </nav>
  );
}
