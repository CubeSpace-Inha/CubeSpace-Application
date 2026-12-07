import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { AiRunOptions as Options, CubeSpaceApi, Skill, Slot } from "@cubespace/protocol";
import type { ShellApi } from "../../../shell";
import type { AiView } from "../../model/aiWindow";
import { useSkillInstall } from "../../hooks/useSkillInstall";
import { appendMention, dollarToken, replaceToken, skillButtonLabel } from "../../model/aiSkillToken";
import { errText } from "../../model/errText";
import { AiSkillMenu } from "./AiSkillMenu";

import { AiRunOptions } from "./AiRunOptions";

// 입력칸과 그 아래 줄(GPT · 생각 세기 · 권한 · 폴더 · 보내기/멈추기). 글은 여기 상태라 새 스냅샷이 와도 남는다
export function AiInput({
  api,
  shell,
  slot,
  view,
  catalog,
  askInstall,
}: {
  api: CubeSpaceApi;
  shell: ShellApi;
  slot: Slot;
  view: AiView;
  catalog: Skill[];
  askInstall: boolean;
}) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [mode, setMode] = useState<"btn" | "dollar" | null>(null); // 스킬 목록을 연 길: 단추 · $ 입력
  const box = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const place = useRef<number | null>(null); // 고른 뒤 캐럿을 둘 자리
  // 받는 중인 스킬 · 받기 확인은 목록이 닫혀도 남도록 목록 위(여기)에서 쥔다
  const inst = useSkillInstall(askInstall, (k, install) => (install ? api.installSkill(k.id) : Promise.resolve()));
  const tok = dollarToken(text, caret);
  const open = view.skills.length > 0 && (mode === "btn" || (mode === "dollar" && !!tok));

  // 고른 글이 들어간 뒤 초점을 입력칸으로 돌리고 캐럿을 $이름 뒤에 둔다
  useLayoutEffect(() => {
    const at = place.current;
    const t = box.current;
    if (at === null || !t) return;
    place.current = null;
    t.focus();
    t.setSelectionRange(at, at);
  }, [text]);
  // 바깥을 누르거나 Esc를 치면 닫힌다(초점이 단추에 있어도)
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setMode(null);
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMode(null);
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const choose = (name: string) => {
    const r = mode === "dollar" && tok ? replaceToken(text, caret, tok, name) : appendMention(text, name);
    place.current = r.caret;
    setText(r.text);
    setCaret(r.caret);
    setMode(null);
  };
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const running = view.state === "run" || view.state === "ask"; // 일하는 동안(묻는 중 포함)은 보내기 자리가 멈추기라 보낼 수 없다
  const ready = view.state === "ready";

  const setting = view.cube?.settings[view.cube.current];
  const scope = JSON.stringify([setting?.usage, setting?.stage, view.runSettings?.model, view.runSettings?.effort]);
  const [draft, setDraft] = useState<{ scope: string; options: Options }>();
  const options = !running && draft?.scope === scope ? draft.options : undefined;

  const send = () => {
    if (running || sending || view.noPreset) return;
    const sent = text;
    setError("");
    setSending(true);
    const request = options ? api.startAi(slot, sent, options) : api.startAi(slot, sent);
    request
      .then(
        () => {
          setText((t) => (t === sent ? "" : t));
          setDraft(undefined);
        },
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
    <div className="composer" ref={root}>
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
        ref={box}
        value={text}
        onChange={(e) => {
          const c = e.target.selectionStart;
          setText(e.target.value);
          setCaret(c);
          setError("");
          if (dollarToken(e.target.value, c)) setMode("dollar");
          else if (mode === "dollar") setMode(null);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={onKey}
      />
      {open && (
        <AiSkillMenu
          rows={view.skills}
          catalog={catalog}
          inst={inst}
          query={mode === "dollar" && tok ? tok.query : null}
          onChoose={choose}
        />
      )}
      <div className="cbar">
        <div className="aimeta">
          <AiRunOptions
            api={api}
            view={view}
            value={options}
            disabled={running || sending || view.noPreset}
            onChange={(options) => setDraft({ scope, options })}
          />
          {view.skills.length > 0 && (
            <button
              type="button"
              className={`tag skb${view.skills.some((r) => !r.ok) ? " warn" : ""}`}
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={() => setMode(open ? null : "btn")}
            >
              {skillButtonLabel(view.skills)}
              <svg className="chev" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          )}
          <details className="aiMore">
            <summary aria-label="추가 작업 설정" title="추가 작업 설정">
              •••
            </summary>
            <div>
              {" "}
              <i className="tag">
                {view.noPreset
                  ? "큐브에 담은 프리셋이 없어요"
                  : view.input?.access === "read"
                    ? "읽기만 해요"
                    : "파일을 고쳐요"}
              </i>
              {/* 일하는 동안에는 그 작업의 폴더가 바뀌지 않으니 잠근다 */}
              <button
                type="button"
                className="tag fold"
                title={view.runSettings?.workDir}
                disabled={running || !!view.runSettings?.workDir}
                onClick={() => void pick()}
              >
                {view.folder ? `${view.folder} 폴더` : "작업 폴더 고르기"}
              </button>
            </div>
          </details>
        </div>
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
          <button type="button" className="send" aria-label="보내기" disabled={sending || view.noPreset} onClick={send}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
