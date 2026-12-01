import { useEffect, useRef, useState } from "react";
import { PRESET_SAMPLES, type Usage } from "@cubespace/protocol";
import { useArrive } from "../../hooks/useArrive";
import { usePull } from "../../hooks/usePull";
import type { DraftState } from "../../layout/DraftContext";
import { DraftMsg } from "./DraftMsg";

// 대화 칸(시안 talk()): 저장한 프리셋을 열었으면 안내 한 줄, 초안이면 대화(용도 → 만드는 과정 → 말로 고치기)와 글 상자.
// scope가 바뀌면(다른 프리셋 · 초안으로 옮기면) 맨 아래를 보이고, 같은 대화에 새 말이 붙으면 그 말만 올라오며 맨 아래로 간다.
// 글 상자의 글은 이 칸이 쥐고 스냅샷과 상관없이 그대로다. 스크롤도 대화가 바뀔 때만 움직인다.
export function Talk({
  state,
  saved,
  draftMode,
  scope,
  onSend,
  onStage,
}: {
  state: DraftState;
  saved: Usage | null;
  draftMode: boolean;
  scope: string;
  onSend: (text: string) => void;
  onStage: (i: number) => void;
}) {
  const { draft, msgs, progress } = state;
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const pull = usePull();
  const busy = progress < 5;
  const refining = !!saved || !!draft || busy;
  useArrive(box, ":scope > *", scope);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [scope, msgs.length, progress]);

  const send = () => {
    const t = text.trim();
    if (!t || busy) return;
    setText("");
    onSend(t);
  };
  const draftAt = msgs.findIndex((m) => "kind" in m);
  const purpose = draft?.purpose ?? (draftAt > 0 ? ((msgs[draftAt - 1] as { text: string }).text ?? "") : "");

  return (
    <section className="talk" aria-label="대화">
      <div ref={box} className="msgs">
        {saved ? (
          <div className="a" data-k="0">
            <p>
              ‘{saved.name}’ {saved.version}판을 열었어요. 스킬은 오른쪽에서 바로 넣고 뺄 수 있어요. 할 일을 고치려면
              아래에 말로 적어 주세요.
            </p>
          </div>
        ) : (
          draftMode &&
          msgs.map((m, i) =>
            "kind" in m ? (
              <div key={i} className="live" data-k={i}>
                <DraftMsg draft={draft} purpose={purpose} progress={progress} onStage={onStage} />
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
          <div className="exs" data-k="exs">
            {PRESET_SAMPLES.map((x) => (
              <button key={x.purpose} type="button" className="btn sm" onClick={() => onSend(x.purpose)}>
                {x.purpose}
              </button>
            ))}
          </div>
        )}
      </div>
      {(saved || draftMode) && (
        <div className="composer">
          <textarea
            rows={2}
            maxLength={2000}
            aria-label={refining ? "바꿀 것" : "용도"}
            placeholder={refining ? "예: 검토에서 성능도 봐 줘" : "예: React와 TypeScript로 만드는 웹 앱 개발"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
              e.preventDefault();
              send();
            }}
          />
          <button type="button" className="send" aria-label="보내기" disabled={busy} onClick={send} {...pull}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 19V5M6 11l6-6 6 6" />
            </svg>
          </button>
        </div>
      )}
    </section>
  );
}
