import { useRef } from "react";
import { LIMITS } from "../../model/draft";

const X = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

// 입력할 때마다 초안에 반영해 늦은 첨삭이 덮어쓰지 못하게 한다. 빈 입력을 벗어나면 편집 전 글을 복구한다.
export function TaskRow({
  index,
  text,
  label,
  disabled = false,
  onChange,
  onRemove,
}: {
  index: number;
  text: string;
  label: string;
  disabled?: boolean;
  onChange: (text: string) => void;
  onRemove: () => void;
}) {
  const before = useRef<string | null>(null);
  const commit = () => {
    const next = text.trim() || before.current || text;
    before.current = null;
    if (next !== text) onChange(next);
  };
  return (
    <div className="task" data-k={index}>
      <span className="n">{index + 1}</span>
      <input
        className="tin"
        maxLength={LIMITS.task}
        aria-label={`${label} 할 일 ${index + 1}`}
        disabled={disabled}
        value={text}
        onChange={(e) => {
          before.current ??= text;
          onChange(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) e.currentTarget.blur();
        }}
      />
      <button
        type="button"
        className="xb"
        aria-label={`할 일 ${index + 1} 지우기`}
        disabled={disabled}
        onClick={onRemove}
      >
        {X}
      </button>
    </div>
  );
}
