import { useEffect, useState } from "react";
import type { AiConversation, CubeSpaceApi } from "@cubespace/protocol";

// 답을 기다리는 질문이 있으면 이 간격으로 다시 읽는다(지난 대화의 /btw 답은 스냅샷으로 오지 않는다)
const PENDING_POLL = 1000;

// 보는 대화의 기록을 읽는다. id가 바뀌거나 지금 작업의 모습(refresh)이 바뀌면 다시 읽고, 늦게 온 응답은 버린다.
// 기록이 아직 없으면(새 작업을 막 시작한 때) null: 화면은 지금 작업만으로 그린다
export function useAiConversation(api: CubeSpaceApi, id: string | null, refresh: string): AiConversation | null {
  const [conv, setConv] = useState<AiConversation | null>(null);
  useEffect(() => {
    if (!id) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () =>
      api.getAiConversation(id).then(
        (c) => {
          if (gone) return;
          setConv(c);
          if (c.runs.some((r) => r.questions.some((q) => q.answer === undefined && q.error === undefined)))
            timer = setTimeout(read, PENDING_POLL);
        },
        () => !gone && setConv(null),
      );
    void read();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [api, id, refresh]);
  return id && conv?.id === id ? conv : null;
}
