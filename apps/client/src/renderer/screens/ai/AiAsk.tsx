import { useState } from "react";
import type { AiApproval, AiRun, CubeSpaceApi, Slot } from "@cubespace/protocol";
import { errText } from "../../model/errText";

// GPT의 물음: 글과 설명, [예] [아니오]. 큐브를 두드려도 같은 답이 된다
export function AiAsk({
  api,
  slot,
  ask,
  expected,
}: {
  api: CubeSpaceApi;
  slot: Slot;
  ask: NonNullable<AiRun["ask"]>;
  expected: AiApproval;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const answer = (yes: boolean) => {
    if (pending) return;
    setPending(true);
    setError("");
    api.answerAi(slot, yes, expected).catch((e: unknown) => {
      setPending(false);
      setError(errText(e));
    });
  };
  return (
    <div className="aiask" role="group" aria-label="GPT의 물음">
      <p>
        {ask.q}
        <small>{ask.d}</small>
      </p>
      <div className="askb">
        <button type="button" className="btn sm pri" disabled={pending} onClick={() => answer(true)}>
          {ask.kind === "stage" ? "다음 단계 시작" : "예"}
        </button>
        <button type="button" className="btn sm" disabled={pending} onClick={() => answer(false)}>
          {ask.kind === "stage" ? "여기서 중지" : "아니오"}
        </button>
      </div>
      <p className="note">큐브를 한 번 두드리면 예, 두 번 두드리면 아니오예요.</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
