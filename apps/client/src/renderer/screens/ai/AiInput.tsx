import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { AiRunOptions as Options, CubeSpaceApi, Skill, Slot } from "@cubespace/protocol";
import { ATTACHMENT_BYTES, ATTACHMENT_COUNT, ATTACHMENT_LIMIT_MESSAGE } from "@cubespace/protocol";
import { readAttachments } from "../../model/readAttachments";
import type { ShellApi } from "../../../shell";
import type { AiView } from "../../model/aiWindow";
import { useSkillInstall } from "../../hooks/useSkillInstall";
import { appendMention, dollarToken, replaceToken, skillButtonLabel } from "../../model/aiSkillToken";
import { errText } from "../../model/errText";
import { AiFilePicker } from "./AiFilePicker";
import { AiMissingSkills } from "./AiMissingSkills";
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
  const [files, setFiles] = useState<File[]>([]);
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
  const [sending, setSendingState] = useState(false);
  const [missingAsk, setMissingAsk] = useState(false); // 보내기 전 못 받은 스킬 확인을 띄웠다
  const sendingNow = useRef(false);
  function setSending(value: boolean) {
    sendingNow.current = value;
    setSendingState(value);
  }
  const running = view.state === "run" || view.state === "ask";
  const ready = view.state === "ready";

  function addFiles(selected: FileList | null) {
    if (!selected?.length || sendingNow.current || (!question && (running || view.noPreset))) return;
    const next = [...files, ...Array.from(selected)];
    if (next.length > ATTACHMENT_COUNT || next.reduce((total, f) => total + f.size, 0) > ATTACHMENT_BYTES) {
      setError(ATTACHMENT_LIMIT_MESSAGE);
      return;
    }
    setError("");
    setFiles(next);
    setQuestionRun(question);
  }

  const setting = view.cube?.settings[view.cube.current];
  const scope = JSON.stringify([
    setting?.usage,
    setting?.stage,
    view.runSettings?.model,
    view.runSettings?.effort,
    view.input?.model,
    view.input?.effort,
  ]);
  const [draft, setDraft] = useState<{ scope: string; options: Options }>();
  const options = !running && draft?.scope === scope ? draft.options : undefined;
  const review = !!setting && view.cube?.reviewPreset === setting.usage;
  const [questionRun, setQuestionRun] = useState<string>();
  const question = questionRun ?? (running ? view.ai?.id : undefined);

  const send = () => {
    if (sendingNow.current) return;
    if (question) {
      if (!text.trim()) return;
      const sent = text;
      setError("");
      setSending(true);
      const request = files.length
        ? readAttachments(files).then((selected) => api.askAi(slot, question, sent, selected))
        : api.askAi(slot, question, sent);
      void request
        .then(
          () => {
            setText((t) => (t === sent ? "" : t));
            setQuestionRun(undefined);
            setFiles([]);
          },
          (e: unknown) => setError(errText(e)),
        )
        .finally(() => setSending(false));
      return;
    }
    if (running || view.noPreset) return;
    // 이 작업에 쓸 스킬 중 못 받은 것이 있으면 askInstall이 켜져 있을 때 먼저 묻고, 꺼져 있으면 받고 시작한다
    if (view.missing.length && askInstall) {
      setError("");
      setMissingAsk(true);
      return;
    }
    begin(view.missing.length > 0);
  };
  // 작업 시작. install이면 못 받은 스킬을 하나씩 받은 뒤 시작하고, 받지 못하면 그 까닭을 보이고 시작하지 않는다
  const begin = (install: boolean) => {
    if (sendingNow.current) return;
    const sent = text;
    const ids = install ? view.missing.map((k) => k.id) : [];
    setError("");
    setSending(true);
    const installed = ids.reduce<Promise<void>>((p, id) => p.then(() => api.installSkill(id)), Promise.resolve());
    const request = installed.then(() =>
      files.length
        ? readAttachments(files).then((selected) => api.startAi(slot, sent, options, selected))
        : options
          ? api.startAi(slot, sent, options)
          : api.startAi(slot, sent),
    );
    request
      .then(
        () => {
          setText((t) => (t === sent ? "" : t));
          setFiles([]);
          setDraft(undefined);
        },
        (e: unknown) => setError(errText(e)),
      )
      .finally(() => {
        setSending(false);
        setMissingAsk(false);
      });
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
    <div
      className="composer"
      ref={root}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        addFiles(e.dataTransfer.files);
      }}
    >
      {error && (
        <p className="aierr" role="alert">
          {error}
        </p>
      )}
      {files.length > 0 && (
        <ul className="aiAttachments" aria-label="첨부 파일">
          {files.map((file, i) => (
            <li key={i}>
              <span title={file.name}>{file.name}</span>
              <button
                type="button"
                aria-label={`${file.name} 첨부 삭제`}
                disabled={sending}
                onClick={() => {
                  setFiles(files.filter((_, index) => i !== index));
                  if (files.length === 1 && !text) setQuestionRun(undefined);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        rows={1}
        maxLength={2000}
        aria-label={question || running ? "작업 중 질문" : "이번에 할 일"}
        readOnly={sending}
        placeholder={question || running ? "진행 중인 작업에 질문하기" : ready ? "이번에 할 일" : "이어서 시킬 일"}
        ref={box}
        value={text}
        onChange={(e) => {
          const c = e.target.selectionStart;
          setText(e.target.value);
          setCaret(c);
          setQuestionRun(e.target.value || files.length ? question : undefined);
          setError("");
          if (dollarToken(e.target.value, c)) setMode("dollar");
          else if (mode === "dollar") setMode(null);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={onKey}
      />
      {missingAsk && view.missing.length > 0 && !running ? (
        <AiMissingSkills
          skills={view.missing}
          busy={sending}
          onInstall={() => begin(true)}
          onSkip={() => begin(false)}
          onCancel={() => setMissingAsk(false)}
        />
      ) : (
        open && (
          <AiSkillMenu
            rows={view.skills}
            catalog={catalog}
            inst={inst}
            query={mode === "dollar" && tok ? tok.query : null}
            onChoose={choose}
          />
        )
      )}
      <div className="cbar">
        <div className="aimeta">
          <AiFilePicker disabled={sending || (!question && (running || view.noPreset))} onFiles={addFiles} />
          {view.canChooseProgression && !running && !question && (
            <select
              aria-label="전체 과정 진행 방식"
              className="tag"
              disabled={sending}
              value={review ? "review" : "auto"}
              title="큐브를 한 번 두드려 진행 방식을 바꿀 수 있어요"
              onChange={(e) =>
                void api.setAiProgression(slot, e.target.value === "review").catch((e: unknown) => setError(errText(e)))
              }
            >
              <option value="auto">끝까지 자동 진행</option>
              <option value="review">단계마다 확인</option>
            </select>
          )}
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
        {question && (
          <button type="button" className="askSend" disabled={sending || !text.trim()} onClick={send}>
            질문 보내기
          </button>
        )}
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
          !question && (
            <button
              type="button"
              className="send"
              aria-label="보내기"
              disabled={sending || view.noPreset}
              onClick={send}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />
              </svg>
            </button>
          )
        )}
      </div>
    </div>
  );
}
