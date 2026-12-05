import { useState } from "react";
import { LIMITS } from "../../model/draft";

const X = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

// 고칠 수 있는 할 일 한 줄(시안 .task + .tin). 적는 중의 글은 이 줄이 쥐고, 칸을 벗어나거나 Enter를 누르면 반영한다.
// 비우고 벗어나면 이전 글로 돌아간다. 밖에서 글이 바뀌면(위 줄이 지워져 한 칸 올라온 때) 그 글을 따라간다.
export function TaskRow({
  index,
  text,
  label,
  disabled = false,
  onCommit,
  onRemove,
}: {
  index: number;
  text: string;
  label: string;
  disabled?: boolean;
  onCommit: (text: string) => void;
  onRemove: () => void;
}) {
  const [v, setV] = useState(text);
  const [seen, setSeen] = useState(text);
  if (text !== seen) {
    setSeen(text);
    setV(text);
  }
  const commit = () => {
    const t = v.trim();
    if (!t) return setV(text);
    if (t !== text) onCommit(t);
  };
  return (
    <div className="task" data-k={index}>
      <span className="n">{index + 1}</span>
      <input
        className="tin"
        maxLength={LIMITS.task}
        aria-label={`${label} 할 일 ${index + 1}`}
        disabled={disabled}
        value={v}
        onChange={(e) => setV(e.target.value)}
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
