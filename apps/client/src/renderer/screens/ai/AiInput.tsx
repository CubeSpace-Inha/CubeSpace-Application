import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { AiQueued, AiRunOptions as Options, CubeSpaceApi, Skill, Slot } from "@cubespace/protocol";
import { ATTACHMENT_BYTES, ATTACHMENT_COUNT, ATTACHMENT_LIMIT_MESSAGE, type AiAttachment } from "@cubespace/protocol";
import { readAttachments } from "../../model/readAttachments";
import type { ShellApi } from "../../../shell";
import type { AiView } from "../../model/aiWindow";
import { useSkillInstall } from "../../hooks/useSkillInstall";
import { appendMention, dollarToken, replaceToken, skillButtonLabel } from "../../model/aiSkillToken";
import { errText } from "../../model/errText";
import { AiFilePicker } from "./AiFilePicker";
import { AiMissingSkills } from "./AiMissingSkills";
import { AiQueue } from "./AiQueue";
import { AiSkillMenu } from "./AiSkillMenu";
import { AiSlashMenu, type SlashCommand } from "./AiSlashMenu";
import { AiSuggest } from "./AiSuggest";
import { AiRunOptions } from "./AiRunOptions";

const BTW = /^\/btw\s+(\S[\s\S]*)$/;

// 입력칸과 그 아래 줄(GPT · 생각 세기 · 권한 · 폴더 · 보내기/멈추기). 글은 여기 상태라 새 스냅샷이 와도 남는다
export function AiInput({
  api,
  shell,
  slot,
  conversation,
  view,
  catalog,
  askInstall,
  queue,
  suggestions,
  btwRun,
  btwOff,
  history,
  drawerOpen,
  onAsked,
}: {
  api: CubeSpaceApi;
  shell: ShellApi;
  slot: Slot;
  conversation: string | null; // 보는 대화. 보낼 때 함께 넘겨 그사이 대화가 바뀌면 core가 거절한다
  view: AiView;
  catalog: Skill[];
  askInstall: boolean;
  queue: AiQueued[]; // 보는 대화에서 기다리는 글
  suggestions?: string[] | "wait"; // 보는 대화의 끝난 작업이 받은 다음 할 일
  btwRun?: string; // /btw로 물을 작업(보는 대화의 마지막). 없으면 /btw를 쓸 수 없다
  btwOff?: string; // 마지막 작업이 있어도 물을 수 없는 까닭(작업 폴더를 모르는 옛 기록)
  history: string[]; // 이 대화의 지난 요청(오래된 것부터)
  drawerOpen: boolean; // 겹쳐 연 대화 서랍: Esc는 서랍이 먼저 받는다
  onAsked?: () => void; // /btw를 보낸 뒤: 지난 대화의 질문은 기록에만 붙어 화면이 다시 읽어야 보인다
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [caret, setCaret] = useState(0);
  const [mode, setMode] = useState<"btn" | "dollar" | null>(null); // 스킬 목록을 연 길: 단추 · $ 입력
  const box = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const place = useRef<number | null>(null); // 고른 뒤 캐럿을 둘 자리
  const more = useRef<HTMLDetailsElement>(null);
  const [slashOff, setSlashOff] = useState(false); // Esc로 닫은 / 메뉴(글이 바뀌면 다시 열린다)
  const [slashAt, setSlashAt] = useState(0);
  const [back, setBack] = useState(-1); // ↑로 거슬러 간 지난 요청의 수(-1 = 안 부름)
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
    if (!selected?.length || sendingNow.current || view.noPreset) return;
    const next = [...files, ...Array.from(selected)];
    if (next.length > ATTACHMENT_COUNT || next.reduce((total, f) => total + f.size, 0) > ATTACHMENT_BYTES) {
      setError(ATTACHMENT_LIMIT_MESSAGE);
      return;
    }
    setError("");
    setFiles(next);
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
  const btwWhy = btwOff ?? (btwRun ? undefined : "물을 작업이 없어요");
  const slashMatch = /^\/\S*$/.test(text);
  const commands: SlashCommand[] = [
    {
      name: "/btw",
      desc: "작업과 따로 묻기 · 하던 작업은 그대로 계속해요",
      ...(btwWhy && { off: btwWhy }),
    },
  ].filter((c) => slashMatch && c.name.startsWith(text));
  const slashOpen = !slashOff && commands.length > 0;
  const pills = Array.isArray(suggestions) && !queue.length && !running ? suggestions : [];
  // Esc = 멈추기. 초점이 어디 있든(보내기 단추가 멈추기로 바뀌면 body로 빠진다) 받도록 창 단계에서 듣는다.
  // 열린 메뉴 · 목록 · 서랍이 먼저 닫히고, 아무것도 없을 때만 멈춘다
  const stoppable = view.state === "run" && !open && !missingAsk && !drawerOpen && !slashOpen;
  useEffect(() => {
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      if (more.current?.open) more.current.open = false;
      else if (stoppable) void api.stopAi(slot).catch((err: unknown) => setError(errText(err)));
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [api, slot, stoppable]);
  const fill = (value: string) => {
    place.current = value.length;
    setText(value);
    setCaret(value.length);
    setBack(-1);
  };

  // 글 하나를 보낸다: /btw는 따로 묻고, 일하는 중이면 대기열에 줄 세우고, 아니면 새 작업을 시작한다
  const deliver = (request: (selected: AiAttachment[] | undefined) => Promise<void>, sent: string) => {
    setError("");
    setSending(true);
    const selected = files.length ? readAttachments(files) : Promise.resolve(undefined);
    void selected
      .then(request)
      .then(
        () => {
          setText((t) => (t === sent ? "" : t));
          setFiles([]);
        },
        (e: unknown) => setError(errText(e)),
      )
      .finally(() => setSending(false));
  };
  const send = () => {
    if (sendingNow.current) return;
    if (/^\/btw(\s|$)/.test(text)) {
      const m = BTW.exec(text);
      if (!btwRun || btwWhy) return setError(btwWhy ?? "물을 작업이 없어요");
      if (!m) return;
      const q = m[1]!;
      return deliver(
        (f) => (f ? api.askAi(slot, btwRun, q, f) : api.askAi(slot, btwRun, q)).then(() => onAsked?.()),
        text,
      );
    }
    if (running) {
      if (!text.trim()) return;
      return deliver((f) => api.queueAi(slot, text, f, conversation), text);
    }
    if (view.noPreset) return;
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
        ? readAttachments(files).then((selected) => api.startAi(slot, sent, options, selected, conversation))
        : api.startAi(slot, sent, options, undefined, conversation),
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
    // 한글을 조합하는 중의 키는 글자를 확정하는 키라 건드리지 않는다
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (slashOpen) {
      const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (step) {
        e.preventDefault();
        setSlashAt((slashAt + step + commands.length) % commands.length);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashOff(true);
        return;
      }
      if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        chooseCommand(commands[slashAt] ?? commands[0]!);
        return;
      }
    }
    if (e.key === "Tab" && !e.shiftKey && !text && pills[0]) {
      e.preventDefault();
      fill(pills[0]);
      return;
    }
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && history.length && (!text || back >= 0)) {
      const next = Math.min(Math.max(back + (e.key === "ArrowUp" ? 1 : -1), -1), history.length - 1);
      if (e.key === "ArrowUp" || back >= 0) e.preventDefault();
      if (next === back) return;
      fill(next < 0 ? "" : history[history.length - 1 - next]!);
      setBack(next);
      return;
    }
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    send();
  };
  const chooseCommand = (c: SlashCommand) => {
    if (c.off) return;
    fill(`${c.name} `);
  };
  // 꺼낸 글과 첨부는 입력칸으로 돌아온다. 첨부가 한도에 안 맞으면 줄을 그대로 두고 알린다(크기는 줄에 실린 값으로 먼저 본다)
  const takeBack = (id: string) => {
    const item = queue.find((q) => q.id === id);
    if (!item) return;
    const extra = item.files ?? [];
    if (
      files.length + extra.length > ATTACHMENT_COUNT ||
      [...files, ...extra].reduce((total, f) => total + f.size, 0) > ATTACHMENT_BYTES
    )
      return setError(ATTACHMENT_LIMIT_MESSAGE);
    void api.unqueueAi(slot, id).then(
      (got) => {
        const back = got.map((f) => new File([Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))], f.name));
        setFiles((now) => [...now, ...back]);
        fill(text ? `${text}\n${item.text}` : item.text);
      },
      (e: unknown) => setError(errText(e)),
    );
  };
  const drop = (id: string) => void api.unqueueAi(slot, id).catch((e: unknown) => setError(errText(e)));
  const sendNow = (id: string) => void api.sendQueuedAi(slot, id).catch((e: unknown) => setError(errText(e)));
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
    <>
      {suggestions && !running && !queue.length && <AiSuggest suggestions={suggestions} onPick={fill} />}
      <AiQueue items={queue} running={running} onTakeBack={takeBack} onRemove={drop} onSendNow={sendNow} />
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
          aria-label={running ? "이어서 시킬 일" : "이번에 할 일"}
          aria-controls={slashOpen ? "aiSlash" : undefined}
          readOnly={sending}
          placeholder={ready ? "이번에 할 일" : "이어서 시킬 일 · /btw 로 따로 묻기"}
          ref={box}
          value={text}
          onChange={(e) => {
            const c = e.target.selectionStart;
            setText(e.target.value);
            setCaret(c);
            setError("");
            setSlashOff(false);
            setSlashAt(0);
            setBack(-1);
            if (dollarToken(e.target.value, c)) setMode("dollar");
            else if (mode === "dollar") setMode(null);
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={onKey}
        />
        {slashOpen && <AiSlashMenu commands={commands} index={slashAt} onChoose={chooseCommand} />}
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
            <AiFilePicker disabled={sending || view.noPreset} onFiles={addFiles} />
            {view.canChooseProgression && !running && (
              <select
                aria-label="전체 과정 진행 방식"
                className="tag"
                disabled={sending}
                value={review ? "review" : "auto"}
                title="큐브를 한 번 두드려 진행 방식을 바꿀 수 있어요"
                onChange={(e) =>
                  void api
                    .setAiProgression(slot, e.target.value === "review")
                    .catch((e: unknown) => setError(errText(e)))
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
            <details className="aiMore" ref={more}>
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
                <button
                  type="button"
                  className="tag"
                  disabled={!!btwWhy}
                  onClick={() => {
                    fill("/btw ");
                    if (more.current) more.current.open = false;
                  }}
                >
                  따로 묻기 (/btw)
                </button>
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
              onClick={() => void api.stopAi(slot).catch((e: unknown) => setError(errText(e)))}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </button>
          ) : (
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
          )}
        </div>
      </div>
    </>
  );
}
