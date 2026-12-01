import type { CSSProperties } from "react";
import type { Cube, Snapshot } from "@cubespace/protocol";
import { cubeView } from "../../model/devices";
import { zoneColor } from "../../model/zones";
import { CubeBattery } from "./CubeBattery";
import { HeldRows } from "./HeldRows";

// 큐브에 마우스를 올리면 뜨는 말풍선 안(시안 hovHtml()): 자리 · 상태 · 배터리, 지금 모드에서 맡은 것과 다른 모드에서 기억 중인 것.
export function CubeHover({ s, c }: { s: Snapshot; c: Cube }) {
  const v = cubeView(s, c);
  const z = zoneColor(s, c);
  return (
    <>
      <div className="thead">
        {z && <i className="zd" style={{ "--z": z } as CSSProperties} />}
        <b>큐브 {c.name}</b>
        <span>{v.text}</span>
        <CubeBattery v={v} />
      </div>
      <HeldRows s={s} c={c} />
    </>
  );
}
