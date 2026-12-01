import { useLayoutEffect, useRef } from "react";
import type { Cube, CubeMode, Snapshot } from "@cubespace/protocol";
import { Face } from "../../parts/Face";
import { Pop } from "../../parts/Pop";
import { calm, ease } from "../../parts/motion";
import { cubeView } from "../../model/devices";
import { faceOf } from "../../model/held";
import { cubeList } from "../../model/presets";
import { CubeBattery } from "./CubeBattery";
import { HeldRows } from "./HeldRows";
import { PopHeader } from "./PopHeader";

// 큐브를 누르면 뜨는 창(시안 popHtml() 큐브 쪽): 모드 두 줄(누르면 그 모드로), 전환 목록의 나머지, 큐브 찾기 · 프리셋 담기.
// 어느 창을 맡을지와 지금 줄은 여기서 바꾸지 않는다(큐브를 돌려 바꾼다).
export function CubePop(p: {
  s: Snapshot;
  c: Cube;
  anchor: HTMLElement;
  onClose: () => void;
  onMode: (mode: CubeMode) => void;
  onFind: () => void;
  onPresets: () => void;
}) {
  const { s, c } = p;
  const v = cubeView(s, c);
  const list = useRef<HTMLDivElement>(null);
  const was = useRef<DOMRect | null>(null);
  // 모드가 바뀌면 지금 줄의 바탕 조각만 예전 자리에서 새 자리로 미끄러진다(시안 GLIDE: 0.38초 --eo)
  useLayoutEffect(() => {
    const el = list.current?.querySelector<HTMLElement>(".now");
    if (!el) return;
    const r = el.getBoundingClientRect();
    const a = was.current;
    was.current = r;
    if (!a || calm() || !el.animate) return;
    const dx = a.left + a.width / 2 - r.left - r.width / 2;
    const dy = a.top + a.height / 2 - r.top - r.height / 2;
    if (Math.abs(dx) + Math.abs(dy) <= 1) return;
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${a.width / r.width}, ${a.height / r.height})` },
        { transform: "none" },
      ],
      { duration: 380, easing: ease("eo"), pseudoElement: "::before" },
    );
  }, [c.mode]);
  return (
    <Pop anchor={p.anchor}>
      <PopHeader tile={<Face {...faceOf(s, c)} />} title={`큐브 ${c.name}`} sub={v.text} onClose={p.onClose}>
        <CubeBattery v={v} />
      </PopHeader>
      <div ref={list} className="mlist" role="radiogroup" aria-label={`큐브 ${c.name}의 모드`}>
        <HeldRows s={s} c={c} onMode={p.onMode} />
      </div>
      <p className="note">
        줄을 누르면 그 모드로 바뀌어요. 큐브는 창 하나와 프리셋 하나를 따로 기억해요.
        {cubeList(s, c).length > 1 && " AI 줄 아래는 큐브를 돌려 바꿀 수 있는 프리셋이에요."}
      </p>
      <div className="acts">
        <button type="button" className="btn sm" onClick={p.onFind}>
          큐브 찾기
        </button>
        <button type="button" className="btn sm ghost" onClick={p.onPresets}>
          프리셋 담기
        </button>
      </div>
    </Pop>
  );
}
