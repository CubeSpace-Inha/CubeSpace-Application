import { useEffect, useRef, useState } from "react";
import { isSmall, PRESET_SAMPLES, type FrameInfo, type Usage, type WorkSize } from "@cubespace/protocol";
import { useArrive } from "../../hooks/useArrive";
import { usePull } from "../../hooks/usePull";
import type { DraftState } from "../../layout/DraftContext";
import { isBuilding } from "../../model/draft";
import { answerPrefix } from "../../model/reviewAnswer";
import { DraftMsg } from "./DraftMsg";
import { SizePick } from "./SizePick";

// 대화 칸(시안 talk()): 저장한 프리셋을 열었으면 안내 한 줄, 초안이면 대화(용도 → 만드는 과정 → 말로 고치기)와 글 상자.
// scope가 바뀌면(다른 프리셋 · 초안으로 옮기면) 맨 아래를 보이고, 같은 대화에 새 말이 붙으면 그 말만 올라오며 맨 아래로 간다.
// 글 상자의 글은 이 칸이 쥐고 스냅샷과 상관없이 그대로다. 스크롤도 대화가 바뀔 때만 움직인다.
// 글 상자 아래 줄에는 작업 크기 고르기와 보내기가 있다. 크기는 초안이 생기거나 저장한 프리셋을 열면 잠긴다.
export function Talk({
  cloudOn,
  defaultGuideName,
  frames,
  state,
  saved,
  draftMode,
  scope,
  onSend,
  onStopAnswer,
  onSize,
  onStage,
}: {
  cloudOn: boolean;
  defaultGuideName?: string;
  frames: FrameInfo[];
  state: DraftState;
  saved: Usage | null;
  draftMode: boolean;
  scope: string;
  onSend: (text: string) => void;
  onStopAnswer: () => void;
  onSize: (size: WorkSize) => void;
  onStage: (i: number) => void;
}) {
  const { draft, msgs, progress } = state;
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const pull = usePull();
  const busy = isBuilding(state) || state.pending === "revise" || !!state.saving;
  const refining = !!saved || !!draft || busy;
  // 작은 작업인지: 저장한 프리셋이나 초안이 있으면 그 틀, 없으면 고른 크기
  const frame = saved?.frame ?? draft?.frame;
  const small = frame ? isSmall(frames, frame) : state.size === "small";
  const locked = !!frame || busy;
  useArrive(box, ":scope > *", scope);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [scope, msgs.length, progress]);

  const send = () => {
    const t = text.trim();
    if (!t || busy || (!cloudOn && refining)) return;
    setText("");
    onSend(t);
  };
  const { answering } = state;
  useEffect(() => {
    if (answering) area.current?.focus();
  }, [answering]);
  const draftAt = msgs.findIndex((m) => "kind" in m);
  const purpose = draft?.purpose ?? (draftAt > 0 ? ((msgs[draftAt - 1] as { text: string }).text ?? "") : "");

  return (
    <section className="talk" aria-label="대화">
      {!cloudOn && <p className="note">서버에 연결해야 프리셋을 고치고 확정할 수 있어요</p>}
      <div ref={box} className="msgs">
        {saved ? (
          <div className="a" data-k="0">
            <p>
              ‘{saved.name}’ {saved.version}판을 열었어요. 고치기를 누르거나 아래에 바꿀 내용을 적어 주세요. 고친 내용은
              검토 후 확정하면 새 판에 반영돼요.
            </p>
          </div>
        ) : (
          draftMode &&
          msgs.map((m, i) =>
            "kind" in m ? (
              <div key={i} className="live" data-k={i}>
                <DraftMsg frames={frames} draft={draft} purpose={purpose} progress={progress} onStage={onStage} />
              </div>
            ) : m.who === "a" ? (
              <div key={i} className="a" data-k={i}>
                <p>{m.text}</p>
              </div>
            ) : (
              <div key={i} className="u" data-k={i}>
                {m.text}
              </div>
            ),
          )
        )}
        {draftMode && !saved && !draft && msgs.length === 1 && (
          <div className="exs" role="group" aria-label="견본 용도" data-k="exs">
            {/* 숨겼거나 모르는 틀의 견본은 누르면 다른 틀의 초안이 오므로 내지 않는다 */}
            {PRESET_SAMPLES.filter((x) => {
              const f = frames.find((y) => y.id === x.frame);
              return !!f && !f.hidden && (f.size === "small") === small;
            }).map((x) => (
              <button key={x.purpose} type="button" className="btn sm" onClick={() => onSend(x.purpose)}>
                {x.purpose}
              </button>
            ))}
          </div>
        )}
        {draftMode && state.pending === "revise" && (
          <p className="note" aria-live="polite">
            초안을 보완하고 있어요.
          </p>
        )}
      </div>
      {(saved || draftMode) && (
        <div className="composer">
          {defaultGuideName && !refining && <p className="guideComposerNote">기본 지침 적용 중 · {defaultGuideName}</p>}
          {answering && (
            <div className="answering" role="note" aria-label="검토 질문">
              <p>{answering.text}</p>
              {answering.question && <p>{answering.question}</p>}
              <button type="button" aria-label="질문 답하기 그만두기" onClick={onStopAnswer}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
          )}
          <textarea
            ref={area}
            rows={2}
            maxLength={answering ? Math.max(0, 2000 - answerPrefix(answering).length) : 2000}
            aria-label={refining ? "바꿀 것" : "용도"}
            placeholder={
              answering
                ? "답을 적어 주세요"
                : refining
                  ? small
                    ? "예: 맞춤법 보기"
                    : "예: 검토에서 성능도 봐 줘"
                  : small
                    ? "예: 문서와 주석의 오타 고치기"
                    : "예: React와 TypeScript로 만드는 웹 앱 개발"
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
              e.preventDefault();
              send();
            }}
          />
          <div className="cbar">
            <SizePick
              size={small ? "small" : "big"}
              locked={locked}
              onPick={(size) => {
                onSize(size);
                area.current?.focus();
              }}
            />
            <button
              type="button"
              className="send"
              aria-label="보내기"
              disabled={busy || (!cloudOn && refining)}
              onClick={send}
              {...pull}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 19V5M6 11l6-6 6 6" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
