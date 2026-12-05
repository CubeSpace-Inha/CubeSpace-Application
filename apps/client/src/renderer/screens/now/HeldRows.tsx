import { Fragment } from "react";
import type { Cube, CubeMode, Snapshot } from "@cubespace/protocol";
import { Face } from "../../parts/Face";
import { cubeList } from "../../model/presets";
import { frameIcon, heldPreset, heldWindow } from "../../model/held";

// 큐브가 맡은 것 두 줄(시안 held()): 창 하나, AI 프리셋 하나.
// onMode가 있으면 누를 수 있는 줄(모드 바꾸기)이고 둘 다 보이며 AI 줄 아래에 전환 목록의 나머지가 붙는다.
// 없으면 보기만 하고, 지금 모드도 아니고 맡은 것도 없는 줄은 뺀다.
export function HeldRows({ s, c, onMode }: { s: Snapshot; c: Cube; onMode?: (mode: CubeMode) => void }) {
  const rest = onMode ? cubeList(s, c).filter((x) => !x.now) : [];
  const lines = [
    { mode: "window", held: heldWindow(s, c), tag: "창", none: "맡은 창 없음" },
    { mode: "ai", held: heldPreset(s, c), tag: "AI", none: "담은 프리셋 없음" },
  ] as const;
  return (
    <>
      {lines.map(({ mode, held, tag, none }) => {
        const on = c.mode === mode;
        if (!onMode && !held && !on) return null;
        const body = (
          <>
            <u>{tag}</u>
            {held ? <Face icon={held.icon} tiny /> : <span className="nof" />}
            <p>
              <b>{held ? held.title : none}</b>
              {held && <span>{held.sub}</span>}
            </p>
            <small>{on ? (onMode ? "지금" : "") : held ? "기억 중" : ""}</small>
          </>
        );
        const cls = on ? "mrow now" : "mrow";
        return (
          <Fragment key={mode}>
            {onMode ? (
              <button type="button" className={cls} role="radio" aria-checked={on} onClick={() => onMode(mode)}>
                {body}
              </button>
            ) : (
              <div className={cls}>{body}</div>
            )}
            {mode === "ai" &&
              rest.map((x, i) => (
                <div key={i} className="mrow sub">
                  <u />
                  <Face icon={frameIcon(x.u.frame)} tiny dim />
                  <p>
                    <b>{x.u.name}</b>
                    <span>{x.label}</span>
                  </p>
                  <small />
                </div>
              ))}
          </Fragment>
        );
      })}
    </>
  );
}
