import { useState } from "react";
import {
  appliedGuideBody,
  GUIDE_BODY_MAX,
  GUIDE_NAME_MAX,
  guideContent,
  guideParts,
  isGuideCommand,
  type GuideApply,
  type GuideItem,
} from "@cubespace/protocol";
import "./GuideApplyForm.css";

export function GuideApplyForm({
  source,
  mine,
  defaultId,
  busy,
  onApply,
  onCancel,
}: {
  source: GuideItem;
  mine: GuideItem[];
  defaultId?: string;
  busy: boolean;
  onApply: (command: GuideApply) => void;
  onCancel: () => void;
}) {
  const [newId] = useState(() => crypto.randomUUID());
  const [targetId, setTargetId] = useState(() => mine.find((g) => g.id === defaultId)?.id ?? mine[0]?.id ?? newId);
  const [name, setName] = useState(source.name);
  const [mode, setMode] = useState<GuideApply["mode"]>(mine.length ? "append" : "replace");
  const [parts, setParts] = useState<number[]>([]);
  const existing = mine.find((g) => g.id === targetId);
  const target = existing ? guideContent(existing) : { id: newId, name: name.trim(), body: "" };
  const command: GuideApply = {
    kind: "apply",
    sourceId: source.id,
    sourceBody: source.body,
    target,
    create: !existing,
    targetPublished: existing?.published ?? false,
    mode,
    parts: mode === "append" ? parts : [],
  };
  const body = appliedGuideBody(command);
  const emptySelection = mode === "append" && !parts.length;
  const valid = body !== null && isGuideCommand(command);
  return (
    <form
      className="guideApplyForm"
      aria-label="공개 지침 적용"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy) onApply(command);
      }}
    >
      <div className="guideDetailHead">
        <small>공개 지침 적용</small>
        <h3>{source.name}</h3>
      </div>
      <label className="guideApplyField">
        적용할 지침
        <select
          autoFocus
          className="tin"
          disabled={busy}
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
        >
          {mine.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
              {g.id === defaultId ? " · 기본 사용 중" : ""} · {g.published ? "공개" : "비공개"}
            </option>
          ))}
          <option value={newId}>새 비공개 지침</option>
        </select>
      </label>
      {!existing && (
        <label className="guideApplyField">
          새 지침 이름
          <input
            className="tin"
            required
            disabled={busy}
            maxLength={GUIDE_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      {existing?.published && <p className="guideApplySharing">공개 중인 지침이라 적용하면 공유 본문도 바뀌어요.</p>}
      <fieldset className="guideApplyModes" disabled={busy}>
        <legend>적용 방식</legend>
        <label>
          <input type="radio" name="guideApplyMode" checked={mode === "replace"} onChange={() => setMode("replace")} />
          본문 전체 교체
        </label>
        <label>
          <input type="radio" name="guideApplyMode" checked={mode === "append"} onChange={() => setMode("append")} />
          선택한 문단 추가
        </label>
      </fieldset>
      {mode === "append" && (
        <fieldset className="guideApplyChoices" disabled={busy}>
          <legend>추가할 문단</legend>
          {guideParts(source.body).map((part, i) => (
            <label key={i}>
              <input
                type="checkbox"
                checked={parts.includes(i)}
                onChange={(e) => setParts(e.target.checked ? [...parts, i] : parts.filter((n) => n !== i))}
              />
              <span>{part.trimEnd()}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="guideApplyPreview">
        <div>
          <h4>적용 전</h4>
          <pre aria-label="적용 전" className="guideMarkdown">
            {target.body || "빈 지침"}
          </pre>
        </div>
        <div>
          <h4>적용 후</h4>
          <pre aria-label="적용 후" className="guideMarkdown">
            {body ??
              (emptySelection
                ? "추가할 문단을 선택해 주세요."
                : `본문은 ${GUIDE_BODY_MAX.toLocaleString("ko-KR")}자까지 저장할 수 있어요.`)}
          </pre>
        </div>
      </div>
      <div className="guideActions">
        <button className="btn sm pri" type="submit" disabled={busy || !valid}>
          적용하기
        </button>
        <button className="btn sm" type="button" disabled={busy} onClick={onCancel}>
          취소
        </button>
      </div>
    </form>
  );
}
