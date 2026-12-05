import { useContext, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import type { Snapshot } from "@cubespace/protocol";
import type { PresetDrag } from "../../hooks/usePresetDrag";
import { DragGhost } from "../../parts/DragGhost";
import { Face } from "../../parts/Face";
import { rise } from "../../parts/motion";
import { frameIcon } from "../../model/held";
import { presetGroups, type PresetRow } from "../../model/presets";
import { DropCubes } from "../presets/DropCubes";
import { DropUnused } from "../presets/DropUnused";
import { CubeChips } from "./CubeChips";
import { NowUi } from "./NowUi";

// 지금 화면 오른쪽 바(시안 presetBar()): 사용할 프리셋은 줄마다 이름 · 틀과 판 · 담긴 큐브와 범위, 쓰지 않는 프리셋은 이름만 흐리게.
// 줄을 누르면 그 프리셋을 연 프리셋 화면으로 간다. 줄을 꾹 눌러 끌면 놓을 자리가 떠서 담고 뺄 수 있다. 같은 큐브를 가리키는 다른 칸에 올리면 이 줄도 밝아진다(hot).
export function PresetBar({ s, drag }: { s: Snapshot; drag: PresetDrag }) {
  const navigate = useNavigate();
  const { hot } = useContext(NowUi);
  const ref = useRef<HTMLDivElement>(null);
  const { used, unused } = presetGroups(s);
  const dragged = drag.on ? s.usages.find((u) => u.id === drag.id) : undefined;
  const zoneN = dragged && used.some((r) => r.u.id === dragged.id) ? <DropUnused drag={drag} /> : null;
  // 화면이 열릴 때 줄이 0.2초 뒤부터 차례로 올라온다
  useEffect(() => {
    if (ref.current) rise(ref.current.querySelectorAll(".prow"), 200, 30);
  }, []);
  const open = (id: string) => navigate({ pathname: "/presets", search: `?open=${id}` });
  const row = ({ u, frame, holders }: PresetRow, un: boolean) => {
    const names = [...new Set(holders.map((h) => h.cube.name))];
    const label = un
      ? `${u.name} 프리셋, 쓰지 않음`
      : `${u.name} 프리셋, ${holders.map((h) => `큐브 ${h.cube.name}에 ${h.label}${h.now ? ", 지금" : ""}`).join(", ")}`;
    const cls = [
      "prow",
      un && "un",
      names.some((n) => hot.has(n)) && "hot",
      drag.id === u.id && (drag.on ? "dsrc" : "press"),
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <li key={u.id}>
        <button
          type="button"
          className={cls}
          data-preset={u.id}
          data-cubes={names.join(" ")}
          aria-label={label}
          onClick={() => open(u.id)}
          {...drag.rowProps(u.id)}
        >
          <Face icon={frameIcon(u.frame)} tiny dim={un} />
          <b>{u.name}</b>
          {!un && (
            <span className="pmeta">
              {frame}, {u.version}판
            </span>
          )}
          {!un && (
            <span className="pcus">
              <CubeChips holders={holders} />
            </span>
          )}
        </button>
      </li>
    );
  };
  return (
    <aside className="pside" aria-label="프리셋">
      <div ref={ref} className="pscroll">
        {s.usages.length === 0 ? (
          <>
            <div className="psh">프리셋</div>
            <ul className="plist">
              <li className="pnone">
                아직 저장한 프리셋이 없어요.
                <button type="button" className="btn sm" onClick={() => navigate("/presets")}>
                  프리셋 만들기
                </button>
              </li>
            </ul>
          </>
        ) : (
          <>
            <div className="psh">
              사용할 프리셋<i>{used.length}</i>
            </div>
            {dragged && <DropCubes s={s} drag={drag} />}
            <ul className="plist">
              {used.length ? (
                used.map((r) => row(r, false))
              ) : (
                <li className="pnone">큐브에 담은 프리셋이 없어요. 프리셋을 열어 큐브에 담으면 여기로 올라와요.</li>
              )}
            </ul>
            {unused.length > 0 && (
              <>
                <div className="psh un">
                  쓰지 않는 프리셋<i>{unused.length}</i>
                </div>
                {zoneN}
                <ul className="plist">{unused.map((r) => row(r, true))}</ul>
              </>
            )}
            {unused.length === 0 && zoneN}
          </>
        )}
      </div>
      {dragged && <DragGhost u={dragged} x={drag.x} y={drag.y} />}
    </aside>
  );
}
