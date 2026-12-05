import { SCENES, type Snapshot } from "@cubespace/protocol";
import { appKeys } from "../../model/ledList";
import { PicView } from "../../parts/PicView";

export type LedPick = { kind: "scene"; scene: number } | { kind: "app"; app: string };

const GROUPS = [...new Set(SCENES.map((x) => x.group))];

export function LedList({ s, pick, onPick }: { s: Snapshot; pick: LedPick; onPick: (p: LedPick) => void }) {
  return (
    <nav className="sg ledList" aria-label="LED 목록">
      {GROUPS.map((g) => (
        <section key={g} aria-label={g}>
          <h3>{g}</h3>
          {SCENES.filter((x) => x.group === g).map((x) => {
            const pic = s.led.scenes[x.scene];
            return (
              <button
                key={x.scene}
                type="button"
                aria-current={pick.kind === "scene" && pick.scene === x.scene ? "true" : undefined}
                onClick={() => onPick({ kind: "scene", scene: x.scene })}
              >
                {x.name}
                {pic && <PicView pic={pic} size={24} label={`${x.name} 그림`} />}
              </button>
            );
          })}
        </section>
      ))}
      <section aria-label="앱">
        <h3>앱</h3>
        {appKeys(s).map((app) => {
          const pic = s.led.apps[app];
          return (
            <button
              key={app}
              type="button"
              aria-current={pick.kind === "app" && pick.app === app ? "true" : undefined}
              onClick={() => onPick({ kind: "app", app })}
            >
              {app}
              {pic && <PicView pic={pic} size={24} label={`${app} 그림`} />}
            </button>
          );
        })}
      </section>
    </nav>
  );
}
