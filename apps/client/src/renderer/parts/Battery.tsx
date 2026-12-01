import type { DevKind } from "../model/devices";
import { BATT_WARN } from "../model/devices";

const f2 = (n: number) => Math.round(n * 100) / 100;

// 배터리 그림과 글자(시안 bat()). 10% 이하는 빨강, 경고 기준 이하는 노랑, 충전 중(가득 아님)이면 숨 쉬듯 깜박인다.
export function Battery({ pct, kind }: { pct: number | null; kind: DevKind }) {
  if (pct === null) return null;
  const level = pct <= 10 ? " crit" : pct <= BATT_WARN ? " low" : "";
  const charging = kind === "chg" && pct < 100 ? " chg" : "";
  return (
    <span className={`bat${level}${charging}`}>
      <svg viewBox="0 0 21 11" aria-hidden="true">
        <rect className="o" x=".6" y=".6" width="17.3" height="9.8" rx="2.6" />
        <rect className="n" x="19" y="3.4" width="1.6" height="4.2" rx=".8" />
        <rect className="f" x="2.2" y="2.2" width={f2(Math.max(1.6, (14.1 * pct) / 100))} height="6.6" rx="1.3" />
      </svg>
      {pct}%
    </span>
  );
}
