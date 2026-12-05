import { Battery } from "../../parts/Battery";
import type { CubeView } from "../../model/devices";

// 창과 말풍선 머리의 배터리: 끊긴 큐브는 마지막으로 안 값을 "마지막 N%"로 적는다
export function CubeBattery({ v }: { v: CubeView }) {
  const pct = v.cube.battPct;
  if (v.kind === "lost") return pct === null ? null : <span className="bat crit">마지막 {pct}%</span>;
  return <Battery pct={pct} kind={v.kind} />;
}
