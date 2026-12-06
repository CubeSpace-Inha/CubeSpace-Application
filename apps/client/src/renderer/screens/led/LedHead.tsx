import { SCENES, APP_ICON_KEY, type Snapshot } from "@cubespace/protocol";
import { LedIcon } from "../../parts/LedIcon";
import { itemState, statusLine, type LedPick } from "../../model/ledList";

const BADGE = { mine: "바꾼 그림", failed: "못 올림", default: "기본", noIcon: "기본" } as const;

export function LedHead({ s, pick, onRetry }: { s: Snapshot; pick: LedPick; onRetry: () => void }) {
  const scene = pick.kind === "scene" ? SCENES.find((x) => x.scene === pick.scene) : undefined;
  const name = pick.kind === "scene" ? (scene?.name ?? "") : pick.app;
  const kicker =
    pick.kind === "scene"
      ? `상호작용 · ${scene?.group ?? ""}`
      : Object.hasOwn(APP_ICON_KEY, pick.app)
        ? "앱 아이콘 · 기본 아이콘 있음"
        : "앱 아이콘 · 그 밖의 앱";
  const state = itemState(s, pick);
  const line = statusLine(s, pick);
  return (
    <header className="ledItemHead">
      <div className="ledTitle">
        <div className="ledTitleText">
          <small>{kicker}</small>
          <h2>{name}</h2>
        </div>
        <span className={`ledBadge ${state}`}>{BADGE[state]}</span>
      </div>
      <div className="ledStatus" data-kind={line.tone}>
        {line.tone === "ok" ? (
          <LedIcon name="check" />
        ) : line.tone === "bad" ? (
          <LedIcon name="alert" />
        ) : (
          <span className="ledStatusDot" aria-hidden="true" />
        )}
        <p role="status">{line.text}</p>
        {line.retry && (
          <button type="button" className="ledRetry" onClick={onRetry}>
            다시 올리기
          </button>
        )}
      </div>
    </header>
  );
}
