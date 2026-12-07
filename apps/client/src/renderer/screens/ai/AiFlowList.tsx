import type { ReactNode } from "react";
import type { AiFlow, Skill } from "@cubespace/protocol";
import { actVerb, skillText, textBlocks } from "../../model/aiFlow";

const CHECK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

function Blocks({ text }: { text: string }) {
  return (
    <>
      {textBlocks(text).map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>{b.text}</p>
        ) : b.kind === "ol" ? (
          <ol key={i}>
            {b.items.map((t, j) => (
              <li key={j}>{t}</li>
            ))}
          </ol>
        ) : (
          <ul key={i}>
            {b.items.map((t, j) => (
              <li key={j}>{t}</li>
            ))}
          </ul>
        ),
      )}
    </>
  );
}

function Act({ f, skills }: { f: Extract<AiFlow, { kind: "act" | "skill" }>; skills: Skill[] }) {
  const busy = f.busy;
  if (f.kind === "skill")
    return (
      <li className={`fact bysk${busy ? " run" : ""}`} aria-busy={busy ? "true" : undefined}>
        <i className="fm" />
        <b>스킬</b>{" "}
        <span>
          <i className="tag">{skills.find((k) => k.id === f.skill)?.name ?? f.skill}</i> {skillText(f.by, busy)}
        </span>
      </li>
    );
  return (
    <li className={`fact${busy ? " run" : ""}`} aria-busy={busy ? "true" : undefined}>
      <i className="fm" />
      <b>{actVerb(f.verb, busy)}</b> <span>{f.text}</span>
    </li>
  );
}

// 일하는 흐름: 말 · 한 일 · 스킬 · 앞 과정 · 끝. 줄은 id로 키를 줘 새 스냅샷이 와도 그대로 남는다
export function AiFlowList({ flow, skills, thinking }: { flow: AiFlow[]; skills: Skill[]; thinking: boolean }) {
  const out: ReactNode[] = [];
  let grp: ReactNode[] = [];
  let gk = "";
  const flush = () => {
    if (grp.length)
      out.push(
        <ul key={`g-${gk}`} className="fgrp">
          {grp}
        </ul>,
      );
    grp = [];
  };
  for (const f of flow) {
    if (f.kind === "act" || f.kind === "skill") {
      if (!grp.length) gk = f.id;
      grp.push(<Act key={f.id} f={f} skills={skills} />);
      continue;
    }
    flush();
    if (f.kind === "say")
      out.push(
        <div key={f.id} className="fsay">
          <Blocks text={f.text} />
        </div>,
      );
    else if (f.kind === "prev")
      out.push(
        f.result ? (
          <details className="stageResult" key={f.id}>
            <summary>
              <b>{f.text} 끝</b>
              <span>{f.result.split("\n")[0]}</span>
            </summary>
            <div className="fsay">
              <Blocks text={f.result} />
            </div>
          </details>
        ) : (
          <p key={f.id} className="fprev">
            {CHECK}
            {f.text} 끝
          </p>
        ),
      );
    else
      out.push(
        <div key={f.id} className="fendw">
          <hr className="fsep" role="separator" />
          <div className="fsay fend">
            <Blocks text={f.text} />
          </div>
        </div>,
      );
  }
  flush();
  return (
    <div className="flow">
      {out}
      {thinking && (
        <p className="fthink">
          생각하는 중
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </p>
      )}
    </div>
  );
}
