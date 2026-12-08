import type { Snapshot } from "@cubespace/protocol";
import { statusLine, type LedPick } from "../../model/ledList";
import { LedIcon } from "../../parts/LedIcon";
export function LedStatus({ s, pick, onRetry }: { s: Snapshot; pick: LedPick; onRetry: () => void }) {
  const line = statusLine(s, pick);
  return (
    <div className="ledStatus" data-kind={line.tone}>
      {line.tone === "ok" ? (
        <LedIcon name="check" size={12} />
      ) : line.tone === "bad" ? (
        <LedIcon name="alert" size={12} />
      ) : (
        <span className="ledStatusDot" aria-hidden="true" />
      )}
      <p role="status">{line.text}</p>
      {line.retry && (
        <button type="button" className="ledRetry" onClick={onRetry}>
          다시 올리기
        </button>
      )}
    </div>
  );
}
