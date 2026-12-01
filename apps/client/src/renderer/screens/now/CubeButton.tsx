import type { CSSProperties } from "react";
import type { Snapshot } from "@cubespace/protocol";
import { Battery } from "../../parts/Battery";
import { Face } from "../../parts/Face";
import type { CubeView } from "../../model/devices";
import { faceOf } from "../../model/held";
import { cubeLabel } from "./cubeLabel";

// 책상 판의 큐브(시안 cubeBtn()). 패드 위에서는 이름표에 이름만(뜨면 "살짝 뜸"), 도크와 책상 위에서는 배터리(끊기면 "끊김")를 적는다.
// at은 판 위의 자리(CSS 길이)다.
export function CubeButton({ s, v, at }: { s: Snapshot; v: CubeView; at?: CSSProperties }) {
  const { cube: c, kind } = v;
  return (
    <button
      type="button"
      className={`cube ${kind}`}
      style={{ "--q": c.slot, ...at } as CSSProperties}
      data-cube={c.name}
      aria-label={cubeLabel(s, v)}
    >
      <Face {...faceOf(s, c)} />
      <span className="cap">
        <span className="c1">
          <b>{c.name}</b>
          {v.place === "pad" ? (
            kind === "lift" && <em>살짝 뜸</em>
          ) : kind === "lost" ? (
            <em>끊김</em>
          ) : (
            <Battery pct={c.battPct} kind={kind} />
          )}
        </span>
      </span>
    </button>
  );
}
