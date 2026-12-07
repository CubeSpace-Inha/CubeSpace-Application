import { DRAFT_V1, DRAFT_V2 } from "./draftV1";

// 낸 적 있는 초안 프롬프트 판 모두. 판을 올려도 옛 판으로 만든 초안의 평가를 받게 빼지 않는다
export const PROMPT_VERSIONS: string[] = [DRAFT_V1.version, DRAFT_V2.version];
