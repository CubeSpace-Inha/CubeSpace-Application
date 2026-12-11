import type { ReviewItem } from "@cubespace/protocol";

// 질문이 없는 ask(옛 서버)는 문장 자체를 질문으로 인용한다
export const questionOf = (item: ReviewItem) => item.question ?? item.text;
// 질문이 길어도 답할 자리가 남도록 보내는 글에는 질문을 500자까지만 싣는다
export const answerPrefix = (item: ReviewItem) => `검토 질문: ${questionOf(item).slice(0, 500)}\n답: `;
