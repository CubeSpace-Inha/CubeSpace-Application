import { Fragment, type ReactNode } from "react";
import { parseMarkdown, type MdInline } from "../../model/markdown";

type Props = {
  text: string;
  onLink: (href: string) => void;
  onPath?: (path: string) => void;
  paths?: string[];
};

// HTML은 쓰지 않고 React 요소로만 그린다. 그래서 글 속 태그는 글자로 남는다
export function Markdown({ text, onLink, onPath, paths }: Props) {
  const spans = (v: MdInline[]): ReactNode[] =>
    v.map((s, i) => {
      if (s.t === "b") return <strong key={i}>{s.v}</strong>;
      if (s.t === "a")
        return (
          <button key={i} type="button" className="mdLink" title={s.href} onClick={() => onLink(s.href)}>
            {s.v}
          </button>
        );
      if (s.t === "code")
        return onPath && paths?.includes(s.v) ? (
          <button key={i} type="button" className="mdPath" onClick={() => onPath(s.v)}>
            <code>{s.v}</code>
          </button>
        ) : (
          <code key={i}>{s.v}</code>
        );
      return <Fragment key={i}>{s.v}</Fragment>; // 글은 껍데기 없이 둔다
    });
  return (
    <div className="md">
      {parseMarkdown(text).map((b, i) => {
        switch (b.t) {
          case "h": {
            const H = `h${b.level}` as "h1" | "h2" | "h3";
            return <H key={i}>{spans(b.v)}</H>;
          }
          case "p":
            return <p key={i}>{spans(b.v)}</p>;
          case "quote":
            return <blockquote key={i}>{spans(b.v)}</blockquote>;
          case "code":
            return (
              <pre key={i}>
                <code>{b.v}</code>
              </pre>
            );
          case "table":
            return (
              <table key={i}>
                <thead>
                  <tr>
                    {b.head.map((c, j) => (
                      <th key={j}>{spans(c)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((r, j) => (
                    <tr key={j}>
                      {r.map((c, k) => (
                        <td key={k}>{spans(c)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          default: {
            const L = b.t;
            return (
              <L key={i}>
                {b.items.map((it, j) => (
                  <li key={j}>{spans(it)}</li>
                ))}
              </L>
            );
          }
        }
      })}
    </div>
  );
}
