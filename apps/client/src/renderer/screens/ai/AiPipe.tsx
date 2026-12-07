import type { AiView } from "../../model/aiWindow";

const Check = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

// 과정 줄. 과정이 하나뿐이면 그리지 않는다. 범위 밖 과정은 흐리다
export function AiPipe({ pipe }: { pipe: AiView["pipe"] }) {
  if (pipe.length < 2) return null;
  return (
    <ol className="aip" aria-label="과정">
      {pipe.map((p, i) => (
        <li
          key={p.key}
          className={p.done ? "fin" : p.now ? "on" : p.on ? "" : "skip"}
          aria-disabled={p.on ? undefined : true}
          aria-current={p.now ? "step" : undefined}
        >
          <span className="num">{p.done ? <Check /> : i + 1}</span>
          <span className="stageName">{p.title}</span>
        </li>
      ))}
    </ol>
  );
}
