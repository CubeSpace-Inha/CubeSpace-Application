import blink from "../../assets/devices/cube-status-blink.gif";
import type { CSSProperties } from "react";
import type { Verdict as VerdictData } from "../../model/devices";

// 판정 문장(시안 .verdict): 제목 한 줄, 풀이, 있으면 한 줄 조언. 제목은 글자 하나씩 나뉘어 서고(시안 split()),
// 낱말은 줄이 갈라지지 않게 묶는다. 읽어 주는 글은 h2의 aria-label에 온전히 둔다.
export function Verdict({ v, onRegister, onAccess }: { v: VerdictData; onRegister: () => void; onAccess: () => void }) {
  let n = 0;
  const words = v.title.split(" ");
  return (
    <div className={`verdict ${v.level}`}>
      <h2 aria-label={v.title}>
        {v.level === "ok" ? <img src={blink} className="status-gif" alt="" /> : <i className="lamp" />}
        {words.map((word, i) => (
          <span key={i}>
            <span className="w" aria-hidden="true">
              {[...word].map((ch, j) => (
                <span key={j} className="c" style={{ "--n": n++ } as CSSProperties}>
                  {ch}
                </span>
              ))}
            </span>
            {i < words.length - 1 && " "}
          </span>
        ))}
      </h2>
      <p>{v.body}</p>
      {v.tip && <p className="tip">{v.tip}</p>}
      {v.action === "register" && (
        <button type="button" className="btn pri" onClick={onRegister}>
          큐브 등록하기
        </button>
      )}
      {v.action === "access" && (
        <button type="button" className="btn pri" onClick={onAccess}>
          설정 열기
        </button>
      )}
    </div>
  );
}
