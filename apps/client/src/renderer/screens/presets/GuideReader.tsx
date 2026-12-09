import { useState } from "react";
import { guideParts } from "@cubespace/protocol";

export function GuideReader({ name, body }: { name: string; body: string }) {
  const [raw, setRaw] = useState(false);
  return (
    <section className="guideReader" aria-label="지침 본문">
      <div className="guideReaderHead">
        <h4>지침 본문</h4>
        <button type="button" className="btn sm" aria-pressed={raw} onClick={() => setRaw(!raw)}>
          Markdown 원문
        </button>
      </div>
      {raw ? (
        <pre className="guideMarkdown">{body}</pre>
      ) : (
        <div className="guideProse">
          {guideParts(body).map((block, i) => {
            const text = block.trimEnd();
            const heading = /^ {0,3}#{1,6}[ \t]+(.+)$/.exec(text.trimStart());
            if (heading) return i === 0 && heading[1] === name ? null : <h5 key={i}>{heading[1]}</h5>;
            if (/^\s*(?:`{3,}|~{3,})/.test(text)) return <pre key={i}>{text}</pre>;
            return <p key={i}>{text}</p>;
          })}
        </div>
      )}
    </section>
  );
}
