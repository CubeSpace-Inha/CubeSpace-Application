import type { Snapshot } from "@cubespace/protocol";
import { syncText } from "../../model/ledList";

export function SyncState({ s, scene }: { s: Snapshot; scene: number }) {
  const text = syncText(s, scene);
  return text ? (
    <p role="status" className="ledSync">
      {text}
    </p>
  ) : null;
}
