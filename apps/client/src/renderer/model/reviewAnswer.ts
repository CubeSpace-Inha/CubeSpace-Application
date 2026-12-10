import type { ReviewItem } from "@cubespace/protocol";

// 질문이 없는 ask(옛 서버)는 문장 자체를 질문으로 인용한다
export const questionOf = (item: ReviewItem) => item.question ?? item.text;
export const answerPrefix = (item: ReviewItem) => `검토 질문: ${questionOf(item)}\n답: `;
