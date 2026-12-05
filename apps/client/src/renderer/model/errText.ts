// 알림에 쓸 거절 이유: Error면 message만(앞에 "Error:"를 붙이지 않는다)
export const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
