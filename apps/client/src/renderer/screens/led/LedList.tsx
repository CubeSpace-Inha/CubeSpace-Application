import { SCENES, type Snapshot } from "@cubespace/protocol";
import { appGroups, defaultAppPic, itemState, type LedPick } from "../../model/ledList";
import { Seg } from "../../parts/Seg";
import { LedTile } from "./LedTile";

// 묶음 순서는 고정한다(SCENES 배열 순서와 다르다)
const GROUPS = ["연결", "움직임", "두드림", "배터리", "그 밖"];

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
  const sceneOf = (g: string) => SCENES.filter((x) => x.group === g);
  const { withIcon, others } = appGroups(s);
  const changed = SCENES.filter((x) => s.led.scenes[x.scene]).length;
  const tabs = [
    ["scene", "상호작용", SCENES.length],
    ["app", "앱 아이콘", withIcon.length + others.length],
  ] as const;
  const changeTab = (kind: LedPick["kind"]) => {
    if (kind === pick.kind) return;
    const app = [...withIcon, ...others][0];
    if (kind === "scene") onPick({ kind, scene: sceneOf(GROUPS[0])[0].scene });
    else if (app) onPick({ kind, app });
  };
  const appTile = (app: string) => (
    <LedTile
      key={app}
      name={app}
      pic={s.led.apps[app] ?? defaultAppPic(app)}
      hasPic={!!s.led.apps[app]}
      state={itemState(s, { kind: "app", app })}
      selected={pick.kind === "app" && pick.app === app}
      onClick={() => onPick({ kind: "app", app })}
    />
  );

  return (
    <nav className="ledList" aria-label="LED 목록">
      <div className="ledTabs">
        <Seg label="LED 종류" options={tabs} value={pick.kind} onChange={changeTab} />
      </div>
      <div className="ledLine">
        <p className="ledSummary">
          {pick.kind === "scene"
            ? `${SCENES.length}개 중 ${changed}개를 바꿨어요. 나머지는 펌웨어 기본 눈을 써요.`
            : `기본 아이콘이 있는 앱은 ${withIcon.length}개예요. 눌러서 바꿀 수 있어요.`}
        </p>
        <p className="ledLegend" aria-hidden="true">
          <span>
            <i className="ledDot" />
            바꾼 그림
          </span>
          <span>
            <i className="ledBang">!</i>못 올림
          </span>
        </p>
      </div>
      {pick.kind === "scene" ? (
        GROUPS.map((g) => (
          <section key={g} aria-label={g}>
            <h3>
              {g}
              <span>{sceneOf(g).length}</span>
            </h3>
            <div className="ledTiles">
              {sceneOf(g).map((x) => (
                <LedTile
                  key={x.scene}
                  name={x.name}
                  pic={s.led.scenes[x.scene] ?? null}
                  hasPic={!!s.led.scenes[x.scene]}
                  state={itemState(s, { kind: "scene", scene: x.scene })}
                  selected={pick.scene === x.scene}
                  onClick={() => onPick({ kind: "scene", scene: x.scene })}
                />
              ))}
            </div>
          </section>
        ))
      ) : (
        <>
          <section aria-label="기본 아이콘 있음">
            <h3>
              기본 아이콘 있음<span>{withIcon.length}</span>
            </h3>
            <div className="ledTiles">{withIcon.map(appTile)}</div>
          </section>
          <section aria-label="그 밖의 앱">
            <h3>
              그 밖의 앱<span>{others.length}</span>
            </h3>
            <div className="ledTiles">{others.map(appTile)}</div>
          </section>
        </>
      )}
      {pick.kind === "scene" && (
        <footer className="ledResend">
          <p>큐브에 보이는 그림이 이 화면과 다르면 모든 장면을 다시 올려요.</p>
          <button type="button" className="ledResendBtn" onClick={onResend}>
            모든 큐브에 다시 올리기
          </button>
        </footer>
      )}
    </nav>
  );
}
