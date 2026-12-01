import { useRef } from "react";
import type { Usage } from "@cubespace/protocol";
import { useGlide } from "../../hooks/useGlide";
import { providerName } from "../../model/provider";

// 과정 네 칸(시안 .pipe). 누르면 그 과정의 할 일과 스킬이 아래에 보인다. 고른 칸의 숫자 둘레 조각이 미끄러져 옮겨 간다.
export function StagePipe({ u, index, onPick }: { u: Usage; index: number; onPick: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useGlide(ref, '[aria-pressed="true"] .num');
  return (
    <div ref={ref} className="pipe" role="group" aria-label="과정">
      {u.stages.map((st, i) => (
        <button key={st.key} type="button" className="pn" aria-pressed={i === index} onClick={() => onPick(i)}>
          <span className="num">{i + 1}</span>
          <b>{st.title}</b>
          <small>{providerName(st.provider)}</small>
        </button>
      ))}
    </div>
  );
}
