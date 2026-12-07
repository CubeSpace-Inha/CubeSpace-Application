import { useEffect, useRef } from "react";
import { isSmall, type FrameInfo } from "@cubespace/protocol";
import { isBuilding, SAMPLE_WHY, type Draft } from "../../model/draft";
import { frameLabel } from "../../model/presets";
import { stageAi } from "../../model/provider";
import { ease, from } from "../../parts/motion";

const CHECK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

// 용도 읽기 다음에 실제 초안의 단계 순서대로 진행을 표시한다.
// 끝난 줄의 표시는 0.4초 동안 0.4배에서 튀어나온다. 끝난 과정을 누르면 오른쪽에서 그 과정이 열린다.
// draft가 아직 없으면(초안을 받는 중) 첫 줄만 돈다.
export function DraftMsg({
  frames,
  draft,
  purpose,
  progress,
  onStage,
}: {
  frames: FrameInfo[];
  draft: Draft | null;
  purpose: string;
  progress: number;
  onStage: (i: number) => void;
}) {
  const ref = useRef<HTMLOListElement>(null);
  const was = useRef(progress);
  useEffect(() => {
    const old = was.current;
    was.current = progress;
    for (let i = old; i < progress; i++) {
      from(
        ref.current?.children[i]?.querySelector(".mk") ?? null,
        { transform: "scale(.4)" },
        { duration: 400, easing: ease("back") },
      );
    }
  }, [progress]);

  const busy = isBuilding({ draft, progress });
  const small = !!draft && isSmall(frames, draft.frame);
  const names = ["용도 읽기", ...(draft?.stages.map((x) => x.title) ?? [])];
  const sub = (i: number) => {
    if (!draft) return "";
    if (i === 0)
      return `${small ? "작은 작업으로" : `${frameLabel(frames, draft.frame)}로`} 만들어요. ${draft.stages.length}단계로 구성했어요. 일하는 태도 ${draft.priorities.length}개`;
    const st = draft.stages[i - 1]!;
    return `${stageAi(st)}가 맡아요. 할 일 ${st.tasks.length}개, 스킬 ${st.skills.length}개`;
  };
  return (
    <div className="a">
      <p>
        ‘{purpose}’에 맞는 프리셋을 {busy ? "만들고 있어요." : "만들었어요."}
      </p>
      <ol ref={ref} className="steps" aria-label="만든 과정">
        {names.map((n, i) => {
          const st = i < progress ? "done" : i === progress ? "run" : "wait";
          const body = (
            <>
              <b>{n}</b>
              {st === "done" && <small>{sub(i)}</small>}
              {st === "run" && (
                <small>
                  만드는 중
                  <span className="dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </small>
              )}
            </>
          );
          return (
            <li key={i === 0 ? "purpose" : `stage-${draft!.stages[i - 1]!.key}`} className={st}>
              <span className="mk">{st === "done" && CHECK}</span>
              {st === "done" && i > 0 ? (
                <button type="button" onClick={() => onStage(i - 1)}>
                  {body}
                </button>
              ) : (
                <span>{body}</span>
              )}
            </li>
          );
        })}
      </ol>
      {draft?.from === "sample" && (
        <p className="note">서버 없이 만든 초안이에요.{draft.why ? ` ${SAMPLE_WHY[draft.why]}` : ""}</p>
      )}
      {!busy && <p>오른쪽에서 단계를 편집하거나 아래에 바꿀 내용을 적어 주세요.</p>}
    </div>
  );
}
