import { windowAppPic, windowName, type Snapshot } from "@cubespace/protocol";
import { CubeTile } from "../../parts/CubeTile";
import { Face } from "../../parts/Face";
import { Pop } from "../../parts/Pop";
import { windowRows } from "../../model/windowRows";
import { zoneColor } from "../../model/zones";
import { PcGlyph } from "./PcGlyph";
import { PopHeader } from "./PopHeader";
import { useContext } from "react";
import { NowUi } from "./NowUi";

// PC를 누르면 뜨는 창(시안 popHtml() PC 쪽): 열린 창 목록. 보기만 한다. 큐브가 맡은 창, 기억 중인 창, 쓰지 않는 창 순서
export function PcPop({ s, anchor, onClose }: { s: Snapshot; anchor: HTMLElement; onClose: () => void }) {
  const ui = useContext(NowUi);
  const rows = windowRows(s);
  const up = s.pad.session === "up";
  const taken = up ? rows.filter((r) => r.state === "now").length : 0;
  return (
    <Pop anchor={anchor} wide>
      <PopHeader
        tile={<PcGlyph />}
        title="이 PC"
        sub={`열린 창 ${rows.length}개 가운데 ${taken}개를 큐브가 맡았어요`}
        onClose={onClose}
      />
      <ul className="wl">
        {rows.map(({ w, owner, state }) => {
          const now = state === "now" && owner;
          return (
            <li
              key={w.id}
              className={now && ui.hot.has(owner.name) ? "wrow hot" : "wrow"}
              data-cube={now ? owner.name : undefined}
            >
              <Face icon={w.app} pic={windowAppPic(s.led.apps, w, s.appIconCatalog)} tiny />
              <p>
                <b>{windowName(w).title}</b>
                {windowName(w).sub && <span>{windowName(w).sub}</span>}
              </p>
              {owner && state !== "locked" && state !== "free" ? (
                <span className="own has">
                  <CubeTile name={owner.name} color={now ? (zoneColor(s, owner) ?? undefined) : undefined} />
                  {state === "memory" && "기억 중"}
                </span>
              ) : (
                <span className="own">{state === "locked" ? "옮길 수 없는 창" : "쓰지 않는 창"}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="note">보기만 해요. 창을 묶고 바꾸는 일은 큐브로 해요.</p>
    </Pop>
  );
}
