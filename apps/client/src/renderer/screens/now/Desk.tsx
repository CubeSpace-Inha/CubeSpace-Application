import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Snapshot } from "@cubespace/protocol";
import type { CubeView } from "../../model/devices";
import type { Zone } from "../../model/zones";
import { CubeButton } from "./CubeButton";
import { DockFigure } from "./DockFigure";
import { PadFigure } from "./PadFigure";

// 책상 한 판(시안 .deskp): 패드, 도크, 책상 위 큐브가 한 면 위에 아래 끝을 맞춰 놓인다.
// 축척(1 mm가 몇 px인지, --mm)은 판의 안쪽 폭에서 잡는다(시안 fit()). 좁으면 패드만 한 줄에 두고 나머지를 아래로 내린다.
export function Desk({ s, views, zs }: { s: Snapshot; views: CubeView[]; zs: Zone[] }) {
  const ref = useRef<HTMLElement>(null);
  const [fit, setFit] = useState({ mm: 2, narrow: false });
  const usb = s.pad.session === "up";
  const pad = views.filter((v) => v.place === "pad");
  const dock = views.filter((v) => v.place === "dock");
  const free = views.filter((v) => v.place === "desk");
  const cols = Math.ceil(free.length / 2);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const all = 223 + 22 + 143.8 + (cols ? 22 + cols * 35.8 + (cols - 1) * 8.6 : 0);
      const narrow = inner < 600;
      const mm = Math.round(Math.max(1.05, Math.min(2.05, inner / (narrow ? 223 : all))) * 1000) / 1000;
      setFit((f) => (f.mm === mm && f.narrow === narrow ? f : { mm, narrow }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cols]);
  return (
    <section
      ref={ref}
      className={fit.narrow ? "deskp narrow" : "deskp"}
      aria-label="책상"
      style={{ "--mm": `${fit.mm}px` } as CSSProperties}
    >
      <div className="fig">
        <PadFigure s={s} views={pad} zs={zs} />
        <div className="figc">패드{!usb && <span className="bad">USB 빠짐</span>}</div>
      </div>
      <div className="fig">
        <DockFigure s={s} views={dock} />
        <div className="figc">
          도크{usb && dock.some((v) => v.kind === "hold") && <span className="hold">전원 확인</span>}
        </div>
      </div>
      {free.length > 0 && (
        <div className="fig">
          <div className="free">
            {free.map((v) => (
              <CubeButton key={v.cube.slot} s={s} v={v} />
            ))}
          </div>
          <div className="figc">책상 위</div>
        </div>
      )}
    </section>
  );
}
