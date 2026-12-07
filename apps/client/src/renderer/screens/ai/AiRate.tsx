import { useState } from "react";
import type { AiRun, CubeSpaceApi, FeedbackItem, Skill, Slot } from "@cubespace/protocol";
import { errText } from "../../model/errText";

type Kind = FeedbackItem["kind"];
const KINDS: { kind: Kind; label: string }[] = [
  { kind: "good", label: "만족" },
  { kind: "bad", label: "불만족" },
  { kind: "bug", label: "버그" },
  { kind: "conflict", label: "충돌" },
];

// 작업 뒤 스킬 평가: 고른 스킬만 보낸다. 자유 입력 칸은 없다
export function AiRate({ api, slot, ai, skills }: { api: CubeSpaceApi; slot: Slot; ai: AiRun; skills: Skill[] }) {
  const ids = ai.read.map((r) => r.id);
  const nameOf = (id: string) => skills.find((s) => s.id === id)?.name ?? id;
  const [kinds, setKinds] = useState<Record<string, Kind>>({});
  const [partner, setPartner] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const picked = ids.filter((id) => kinds[id]);
  const ready = picked.length > 0 && picked.every((id) => kinds[id] !== "conflict" || partner[id]);
  const send = () => {
    const items: FeedbackItem[] = picked.map((skill) =>
      kinds[skill] === "conflict" ? { skill, kind: "conflict", with: partner[skill]! } : { skill, kind: kinds[skill]! },
    );
    setBusy(true);
    setError("");
    void api.sendFeedback(slot, items).catch((e: unknown) => {
      setError(errText(e));
      setBusy(false);
    });
  };

  return (
    <div className="airate">
      <h4 className="aicap">이번에 쓴 스킬은 어땠나요?</h4>
      <small>고른 스킬만 보내요. 할 일 글과 작업 내용은 보내지 않아요.</small>
      {ids.map((id) => (
        <div key={id} className="rrow" role="radiogroup" aria-label={`${nameOf(id)} 평가`}>
          <span className="rname">{nameOf(id)} 평가</span>
          {KINDS.map(({ kind, label }) => (
            <label key={kind}>
              <input
                type="radio"
                name={`rate-${id}`}
                checked={kinds[id] === kind}
                disabled={kind === "conflict" && ids.length < 2}
                onChange={() => setKinds({ ...kinds, [id]: kind })}
              />
              {label}
            </label>
          ))}
          {kinds[id] === "conflict" && (
            <select
              aria-label={`${nameOf(id)}와 충돌한 스킬`}
              value={partner[id] ?? ""}
              onChange={(e) => setPartner({ ...partner, [id]: e.target.value })}
            >
              <option value="" />
              {ids
                .filter((o) => o !== id)
                .map((o) => (
                  <option key={o} value={o}>
                    {nameOf(o)}
                  </option>
                ))}
            </select>
          )}
        </div>
      ))}
      <button type="button" className="btn sm pri" disabled={!ready || busy} onClick={send}>
        평가 보내기
      </button>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
