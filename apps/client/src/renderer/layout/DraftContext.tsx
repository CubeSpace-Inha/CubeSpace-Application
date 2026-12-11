import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import type { WorkSize, PresetReview, PresetMessage, ReviewItem } from "@cubespace/protocol";
import { GREET, type Draft } from "../model/draft";

export type Msg = (PresetMessage & { reviewContext?: string }) | { who: "a"; kind: "draft" };
// progress: 용도 읽기 + 과정마다 한 걸음(model/draft.ts의 stepsOf). 다 만들었으면 걸음 수와 같다. draft가 null이고 progress가 0이면 초안을 받는 중이다
// size = 새 프리셋 입력칸 아래에서 고른 작업 크기(초안이 생기기 전까지만 쓴다). 스냅샷이 와도 남도록 여기에 둔다
export type DraftState = {
  draft: Draft | null;
  msgs: Msg[];
  progress: number;
  stage: number;
  size: WorkSize;
  review?: PresetReview;
  reviewContext?: string;
  pending?: "review" | "revise";
  request?: symbol;
  answering?: ReviewItem; // 답하기를 눌러 다음 글을 그 질문의 답으로 보내는 중
  reviewAfter?: symbol; // 이 요청이 첨삭을 끝내면 다시 검토한다
  saving?: boolean;
};

export const NEW_DRAFT: DraftState = {
  draft: null,
  msgs: [{ who: "a", text: GREET }],
  progress: 5,
  stage: 0,
  size: "big",
};

type Ctl = { state: DraftState; set(next: DraftState): void; get(): DraftState };
const Ctx = createContext<Ctl | null>(null);

// 초안과 대화는 스냅샷이 아니라 앱이 켜져 있는 동안 여기에 있다(화면을 옮겨 다녀도 남는다).
// get()은 늦게 도착한 응답이 그 사이 바뀐 값을 읽을 때 쓴다.
export function DraftProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(NEW_DRAFT);
  const last = useRef(state);
  const set = useCallback((next: DraftState) => {
    last.current = next;
    setState(next);
  }, []);
  const get = useCallback(() => last.current, []);
  return <Ctx.Provider value={{ state, set, get }}>{children}</Ctx.Provider>;
}

export function useDraft(): Ctl {
  const c = useContext(Ctx);
  if (!c) throw new Error("DraftProvider 안에서만 쓸 수 있어요");
  return c;
}
