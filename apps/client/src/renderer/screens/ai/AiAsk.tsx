import { useState } from "react";
import type { CubeSpaceApi, Slot } from "@cubespace/protocol";
import { errText } from "../../model/errText";

// GPT의 물음: 글과 설명, [예] [아니오]. 큐브를 두드려도 같은 답이 된다
export function AiAsk({ api, slot, ask }: { api: CubeSpaceApi; slot: Slot; ask: { q: string; d: string } }) {
  const [error, setError] = useState("");
  const answer = (yes: boolean) => {
    setError("");
    api.answerAi(slot, yes).catch((e: unknown) => setError(errText(e)));
  };
  return (
    <div className="aiask" role="group" aria-label="GPT의 물음">
      <p>
        {ask.q}
        <small>{ask.d}</small>
      </p>
      <div className="askb">
        <button type="button" className="btn sm pri" onClick={() => answer(true)}>
          예
        </button>
        <button type="button" className="btn sm" onClick={() => answer(false)}>
          아니오
        </button>
      </div>
      <p className="note">큐브를 한 번 두드리면 예, 두 번 두드리면 아니오예요.</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
