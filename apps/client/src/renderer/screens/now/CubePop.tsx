import { useRef } from "react";
import type { Cube, CubeMode, Snapshot } from "@cubespace/protocol";
import { useGlide } from "../../hooks/useGlide";
import { Face } from "../../parts/Face";
import { Pop } from "../../parts/Pop";
import { cubeView } from "../../model/devices";
import { faceOf } from "../../model/held";
import { CubeBattery } from "./CubeBattery";
import { HeldRows } from "./HeldRows";
import { PopHeader } from "./PopHeader";

// 큐브를 누르면 뜨는 창(시안 popHtml() 큐브 쪽): 모드 두 줄(누르면 그 모드로), 깜빡이기 · 프리셋 변경 · 창 변경(창 모드).
// 프리셋 변경은 홈 오른쪽 목록에서 이어진다.
export function CubePop(p: {
  s: Snapshot;
  c: Cube;
  anchor: HTMLElement;
  onClose: () => void;
  onMode: (mode: CubeMode) => void;
  onFind: () => void;
  onPresets: () => void;
  onWindows: () => void;
  onOpenAi?: () => void; // AI 창을 다시 연다(앱 main이 있을 때만). AI 모드 큐브가 패드 위에 있을 때 단추가 나온다
}) {
  const { s, c } = p;
  const v = cubeView(s, c);
  const list = useRef<HTMLDivElement>(null);
  // 모드가 바뀌면 지금 줄의 바탕 조각만 예전 자리에서 새 자리로 미끄러진다(시안 GLIDE: 0.38초 --eo)
  useGlide(list, ".now");
  return (
    <Pop anchor={p.anchor}>
      <PopHeader tile={<Face {...faceOf(s, c)} />} title={`큐브 ${c.name}`} sub={v.text} onClose={p.onClose}>
        <CubeBattery v={v} />
      </PopHeader>
      <div ref={list} className="mlist" role="radiogroup" aria-label={`큐브 ${c.name}의 모드`}>
        <HeldRows s={s} c={c} onMode={p.onMode} />
      </div>
      <p className="note">줄을 누르면 그 모드로 바뀌어요. 큐브는 창 하나와 프리셋 하나를 따로 기억해요.</p>
      <div className="acts">
        <button type="button" className="btn sm" onClick={p.onFind}>
          깜빡이기
        </button>
        <button type="button" className="btn sm ghost" onClick={p.onPresets}>
          프리셋 변경
        </button>
        {p.onOpenAi && c.mode === "ai" && c.xy && (
          <button type="button" className="btn sm" onClick={p.onOpenAi}>
            AI 창 열기
          </button>
        )}
        {/* 창은 창 모드에서만 바꾼다(AI 모드 큐브는 돌려도 프리셋을 고른다) */}
        {c.mode === "window" && (
          <button type="button" className="btn sm ghost" onClick={p.onWindows}>
            창 변경
          </button>
        )}
      </div>
    </Pop>
  );
}
