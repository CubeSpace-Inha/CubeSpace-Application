import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Snapshot } from "@cubespace/protocol";
import { Battery } from "../../parts/Battery";
import { Face } from "../../parts/Face";
import type { CubeView } from "../../model/devices";
import { faceOf } from "../../model/held";
import type { Zone } from "../../model/zones";
import { cubeLabel } from "./cubeLabel";
import { MiniPad } from "./MiniPad";
import { PcGlyph } from "./PcGlyph";
import { RailNode } from "./RailNode";
import { Wire } from "./Wire";

// 연결 줄(시안 .rail): PC ─ 패드 ─ 큐브들. 칸 수는 2 + 큐브 수이고 CSS(--n)와 선이 같은 수로 나눈다.
// 선은 이 줄의 실제 폭으로 그린다(ResizeObserver가 없으면 폭 0으로 한 번만).
export function Rail({ s, views, zs }: { s: Snapshot; views: CubeView[]; zs: Zone[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => setW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const usb = s.pad.session === "up";
  const linked = views.filter((v) => v.kind !== "lost" && v.kind !== "unk").length;
  return (
    <div ref={ref} className="rail" role="group" aria-label="연결" style={{ "--n": 2 + views.length } as CSSProperties}>
      <Wire w={w} views={views} usb={usb} />
      <RailNode className="pc" i={0} dev="pc" label="이 PC" tile={<PcGlyph />} name="PC" status="앱 실행 중" />
      <RailNode
        className={usb ? "np" : "np lost"}
        i={1}
        dev="pad"
        label={`패드, ${usb ? "USB 연결됨" : "USB 빠짐"}`}
        tile={<MiniPad zs={zs} />}
        name="패드"
        status={usb ? `큐브 ${linked}개 연결` : "USB 빠짐"}
        statusClass={usb ? undefined : "lost"}
      />
      {views.map((v, i) => (
        <RailNode
          key={v.cube.slot}
          className={`cn ${v.kind}`}
          i={i + 2}
          cube={v.cube.name}
          label={cubeLabel(s, v)}
          tile={<Face {...faceOf(s, v.cube)} />}
          name={
            <>
              {v.cube.name}
              <Battery pct={v.cube.battPct} kind={v.kind} />
            </>
          }
          status={v.text}
          statusClass={v.kind}
        />
      ))}
    </div>
  );
}
