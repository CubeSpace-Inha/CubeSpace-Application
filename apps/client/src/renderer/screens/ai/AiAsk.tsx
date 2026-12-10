import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { AiApproval, AiRun, CubeSpaceApi, Slot } from "@cubespace/protocol";
import { errText } from "../../model/errText";

const CUBE = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
    <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
    <path className="top" d="M12 3l8 4.5-8 4.5-8-4.5z" />
  </svg>
);
const PREVIEW_LINES = 3;

const taps = (n: number) => (
  <span className="taps" aria-hidden="true">
    {Array.from({ length: n }, (_, i) => (
      <i key={i} />
    ))}
  </span>
);

// 물음 카드: 입력칸 자리를 대신해 아래에 고정된다. 큐브를 두드려도 같은 답이 된다.
// 초점은 단추로 옮기지 않고 Esc도 받지 않는다(실수로 승인하지 않게)
export function AiAsk({
  api,
  slot,
  run,
  expected,
  folder,
}: {
  api: CubeSpaceApi;
  slot: Slot;
  run: AiRun;
  expected: AiApproval;
  folder: string;
}) {
  const ask = run.ask!;
  const stage = ask.kind === "stage";
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [more, setMore] = useState(false);
  const [clipped, setClipped] = useState(false); // 접힌 3줄을 넘는다(줄바꿈 없는 긴 문단도)
  const box = useRef<HTMLParagraphElement>(null);
  const answer = (yes: boolean) => {
    if (pending) return;
    setPending(true);
    setError("");
    api.answerAi(slot, yes, expected).catch((e: unknown) => {
      setPending(false);
      setError(errText(e));
    });
  };
  const next = run.stages[run.at];
  const result = stage ? run.flow.findLast((f) => f.kind === "prev")?.result : undefined;
  const lines = result?.split("\n").filter((l) => l.trim()) ?? [];
  // 줄 수만 세면 긴 문단 하나가 카드를 밀어 단추가 창 밖으로 나간다: 접힌 상자가 넘치는지 재어 더 보기를 준다
  useLayoutEffect(() => {
    const el = box.current;
    if (el && !more) setClipped(el.scrollHeight > el.clientHeight + 1);
  }, [result, more]);
  const scope = [
    folder ? `${folder} 폴더 안에서만` : "작업 폴더 안에서만",
    "이번 작업 동안",
    ...(next?.access === "write" ? ["명령 실행 포함"] : []),
  ].join(" · ");
  return (
    <div className="appr" role="group" aria-label="GPT의 물음">
      <div className="apprTop">
        <span className="apprIc">{CUBE}</span>
        <div>
          <h3>{ask.q}</h3>
          <p>{ask.d}</p>
        </div>
      </div>
      {lines.length > 0 && (
        <div className="apprPrev">
          <p ref={box} className={more ? "apprText" : "apprText clamp"}>
            {(more ? lines : lines.slice(0, PREVIEW_LINES)).map((l, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                <span>{l}</span>
              </Fragment>
            ))}
          </p>
          {(more || clipped || lines.length > PREVIEW_LINES) && (
            <button type="button" className="apprMore" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? "접기" : "더 보기"}
            </button>
          )}
        </div>
      )}
      <p className="apprScope">{scope}</p>
      <div className="apprBtns">
        <button type="button" className="choice yes" disabled={pending} onClick={() => answer(true)}>
          {stage ? `${next?.title ?? "다음 단계"} 시작` : "예, 고쳐도 돼요"}
          {taps(1)}
        </button>
        <button type="button" className="choice no" disabled={pending} onClick={() => answer(false)}>
          {stage ? "여기서 중지" : "아니오"}
          {taps(2)}
        </button>
      </div>
      <p className="tapNote">큐브를 두드려도 돼요. 점 하나는 한 번, 둘은 두 번</p>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
