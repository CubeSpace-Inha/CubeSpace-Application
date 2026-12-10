import { useEffect, useRef, useState } from "react";
import { Markdown } from "./Markdown";

// 오른쪽에서 겹쳐 열리는 마크다운 미리보기 판. 바깥을 누르거나 Esc로 닫는다
export function AiFilePreview({
  path,
  text,
  error,
  onLink,
  onEditor,
  onClose,
}: {
  path: string;
  text: string;
  error: string;
  onLink: (href: string) => void;
  onEditor: () => void;
  onClose: () => void;
}) {
  const [raw, setRaw] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.focus();
  }, []);
  useEffect(() => {
    // 캡처 단계에서 먼저 받아 서랍 · 멈추기의 Esc로 넘기지 않는다
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [onClose]);
  return (
    <div
      className="sheetWrap"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`${path} 미리보기`} tabIndex={-1} ref={panel}>
        <div className="sheetHead">
          <b>{path}</b>
          <button type="button" className="btn sm" aria-pressed={!raw} onClick={() => setRaw(false)}>
            보기
          </button>
          <button type="button" className="btn sm" aria-pressed={raw} onClick={() => setRaw(true)}>
            원문
          </button>
          <button type="button" className="btn sm" onClick={onEditor}>
            편집기로 열기
          </button>
          <button type="button" className="ib" aria-label="미리보기 닫기" onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {error && (
          <p className="note bad sheetErr" role="alert">
            {error}
          </p>
        )}
        <div className="sheetBody">
          {raw ? <pre className="sheetRaw">{text}</pre> : <Markdown text={text} onLink={onLink} />}
        </div>
      </div>
    </div>
  );
}
