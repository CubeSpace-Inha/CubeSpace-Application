import { useState, type KeyboardEvent } from "react";
import type { CubeSpaceApi, Slot } from "@cubespace/protocol";
import type { ShellApi } from "../../../shell";
import type { AiView } from "../../model/aiWindow";
import { errText } from "../../model/errText";

const EFF = ["낮음", "보통", "높음"] as const;

// 입력칸과 그 아래 줄(GPT · 생각 세기 · 권한 · 폴더 · 보내기/멈추기). 글은 여기 상태라 새 스냅샷이 와도 남는다
export function AiInput({ api, shell, slot, view }: { api: CubeSpaceApi; shell: ShellApi; slot: Slot; view: AiView }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const running = view.state === "run" || view.state === "ask"; // 일하는 동안(묻는 중 포함)은 보내기 자리가 멈추기라 보낼 수 없다
  const ready = view.state === "ready";

  const send = () => {
    if (running || sending) return;
    const sent = text;
    setError("");
    setSending(true);
    api
      .startAi(slot, sent)
      .then(
        () => setText((t) => (t === sent ? "" : t)),
        (e: unknown) => setError(errText(e)),
      )
      .finally(() => setSending(false));
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // 한글을 조합하는 중의 Enter는 글자를 확정하는 키라 보내지 않는다
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    send();
  };
  const pick = async () => {
    setError("");
    try {
      const dir = await shell.pickFolder();
      if (dir !== null) await api.setPrefs({ workDir: dir });
    } catch (e) {
      setError(errText(e));
    }
  };

  return (
    <div className="composer">
      {error && (
        <p className="aierr" role="alert">
          {error}
        </p>
      )}
      <textarea
        rows={1}
        maxLength={2000}
        aria-label="이번에 할 일"
        placeholder={ready ? "이번에 할 일" : "이어서 시킬 일"}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError("");
        }}
        onKeyDown={onKey}
      />
      <div className="cbar">
        <span className="aimeta">
          <i className="tag">GPT</i>
          <i className={`tag eff${view.effortEdit ? " on" : ""}`} aria-current={view.effortEdit ? "true" : undefined}>
            <span>생각 세기 {EFF[view.effort]}</span>
            <i aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <b key={i} className={i <= view.effort ? "on" : undefined} />
              ))}
            </i>
            {view.effortEdit && <span>다이얼로 바꿔요</span>}
          </i>
          <i className="tag">{view.stage?.access === "read" ? "읽기만 해요" : "파일을 고쳐요"}</i>
          {/* Task 41: 스킬 단추와 메뉴(.skb · .skm)가 여기 들어간다 */}
          <button type="button" className="tag fold" onClick={() => void pick()}>
            {view.folder ? `${view.folder} 폴더` : "작업 폴더 고르기"}
          </button>
        </span>
        {running ? (
          <button
            type="button"
            className="send halt"
            aria-label="멈추기"
            onClick={() => api.stopAi(slot).catch((e: unknown) => setError(errText(e)))}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
          </button>
        ) : (
          <button type="button" className="send" aria-label="보내기" disabled={sending} onClick={send}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
