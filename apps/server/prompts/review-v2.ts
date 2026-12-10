import { object, string } from "./presetSchema";

const item = object({ text: string, kind: { enum: ["apply", "ask"] }, question: string });
const items = { type: "array", items: item };
export const review = object({ errors: items, suggestions: items });
export const reviewRules =
  "용도, 우선순위, 단계 배치와 순서, 할 일, 스킬과 권한을 함께 검토한다. 단계 배치와 순서는 앞 단계 결과가 필요한 단계가 뒤에 오는지, 빠지거나 겹친 단계가 없는지, 합치거나 나눌 단계가 있는지, 단계마다 권한이 맞는지 본다. 지침에서 특정 스킬을 요구하면 그 단계에 연결되어 있는지 확인한다. 실행 불가능한 충돌만 errors에 넣고 선택적인 개선은 suggestions에 넣는다. 항목마다 text에 단계 이름, 이유, 구체적인 수정 방법을 적는다. 초안과 대화의 정보만으로 고칠 수 있으면 kind를 apply로 하고 question은 빈 문자열로 둔다. 사용자만 아는 조건, 취향, 도구, 기준값이 필요하면 kind를 ask로 하고 question에 질문 한 줄을 적는다. 애매하면 ask로 한다. 스킬을 쓸 조건이 지침에 없으면 ask로 한다. 지적할 것이 없으면 빈 배열로 둔다. 초안을 수정하지 않는다.";

export const reviewVersion = "review-v2";
