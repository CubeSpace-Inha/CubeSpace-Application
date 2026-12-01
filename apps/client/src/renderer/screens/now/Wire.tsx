import type { CSSProperties } from "react";
import type { CubeView } from "../../model/devices";

const f2 = (n: number) => Math.round(n * 100) / 100;
const Y = 10; // 가로선 높이
const B = 34; // 아래 끝
const R = 7; // 모서리 둥글기

// 연결 선(시안 drawWire()): 칸 수 N = 2 + 큐브 수, 칸의 가운데는 폭을 N으로 나눈 곳이다(CSS 격자의 --n과 같은 N).
// 실선은 연결됨, 빨강 끊긴 선은 끊김, 노랑은 기다리는 중, 점선은 알 수 없음. 점은 큐브에서 패드로, 패드에서 PC로 흐른다.
export function Wire({ w, views, usb }: { w: number; views: CubeView[]; usb: boolean }) {
  const N = 2 + views.length;
  const cx = (i: number) => f2(((i + 0.5) * w) / N);
  const mid01 = f2((cx(0) + cx(1)) / 2);
  const mid12 = f2((cx(1) + cx(2)) / 2);
  const last = N - 1;
  const live = (k: string) => k === "ok" || k === "chg";
  const cut = (x: number, y: number) => (
    <>
      <circle className="cut" cx={x} cy={y} r="5.5" />
      <path d={`M${f2(x - 2.2)} ${f2(y - 2.2)}l4.4 4.4m0-4.4l-4.4 4.4`} stroke="var(--bad-l)" />
    </>
  );
  return (
    <svg className="wire" viewBox={`0 0 ${w} 34`} aria-hidden="true">
      <path
        className={`base ${usb ? "" : "lost"}`}
        pathLength="100"
        d={`M${cx(0)} ${B}V${Y + R}Q${cx(0)} ${Y} ${f2(cx(0) + R)} ${Y}H${f2(cx(1) - R)}Q${cx(1)} ${Y} ${cx(1)} ${Y + R}V${B}`}
      />
      {views.length > 0 && (
        <path
          className={`base ${usb ? "" : "unk"}`}
          pathLength="100"
          d={`M${cx(1)} ${Y + R}Q${cx(1)} ${Y} ${f2(cx(1) + R)} ${Y}H${f2(cx(last) - R)}Q${cx(last)} ${Y} ${cx(last)} ${Y + R}V${B}`}
        />
      )}
      {views.map((v, i) => {
        const x = cx(i + 2);
        const k = v.kind;
        return (
          <g key={v.cube.slot}>
            {i < views.length - 1 && (
              <path className={`base ${live(k) ? "" : k}`} pathLength="100" d={`M${x} ${Y}V${B}`} />
            )}
            {i === views.length - 1 && !live(k) && (
              <>
                <path d={`M${x} ${Y + R + 3}V${B}`} stroke="var(--bg)" strokeWidth="4" />
                <path className={k} d={`M${x} ${Y + R + 3}V${B}`} />
              </>
            )}
            {k === "lost" && cut(x, Y + 15)}
            {live(k) && (
              <path
                className="sig"
                pathLength="100"
                style={{ "--c": "var(--faint)", "--d": `${f2(-i * 0.6)}s` } as CSSProperties}
                d={`M${x} ${B}V${Y}H${cx(1)}V${B}`}
              />
            )}
          </g>
        );
      })}
      {usb ? (
        <path
          className="sig"
          pathLength="100"
          style={{ "--c": "var(--faint)", "--d": "-.3s" } as CSSProperties}
          d={`M${cx(1)} ${B}V${Y}H${cx(0)}V${B}`}
        />
      ) : (
        cut(mid01, Y)
      )}
      <text x={mid01} y={Y + 17} textAnchor="middle" className={usb ? undefined : "bad"}>
        {w > 520 ? "USB" : ""}
      </text>
      {views.length > 0 && (
        <text x={mid12} y={Y + 17} textAnchor="middle">
          {w > 520 ? "무선" : ""}
        </text>
      )}
    </svg>
  );
}
