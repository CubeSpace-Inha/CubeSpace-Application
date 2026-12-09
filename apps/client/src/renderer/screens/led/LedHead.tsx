import { SCENES, type Snapshot } from "@cubespace/protocol";
import { appUse } from "../../model/ledCatalog";
import { itemState, type LedPick } from "../../model/ledList";

const BADGE = { mine: "바꾼 그림", failed: "못 올림", default: "기본", noIcon: "기본" } as const;

export function LedHead({ s, pick }: { s: Snapshot; pick: LedPick }) {
  const scene = pick.kind === "scene" ? SCENES.find((x) => x.scene === pick.scene) : undefined;
  const name = pick.kind === "scene" ? (scene?.name ?? "") : pick.app;
  const kicker = pick.kind === "scene" ? `상호작용 · ${scene?.group ?? ""}` : `앱 아이콘 · ${appUse(pick.app)}`;
  const state = itemState(s, pick);
  return (
    <header className="ledItemHead">
      <small>{kicker}</small>
      <h2>{name}</h2>
      <span className={`ledBadge ${state}`}>{BADGE[state]}</span>
    </header>
  );
}
