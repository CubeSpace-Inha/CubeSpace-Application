import type { Snapshot } from "@cubespace/protocol";
import { padText, syncText, type LedPick } from "../../model/ledList";

// 패드 줄(그림을 못 받는 펌웨어)은 무엇을 골랐든, 항목 줄은 고른 것에 걸린 것만
export function SyncState({ s, pick }: { s: Snapshot; pick: LedPick }) {
  return [padText(s), syncText(s, pick)].map(
    (text) =>
      text && (
        <p key={text} role="status" className="ledSync">
          {text}
        </p>
      ),
  );
}
