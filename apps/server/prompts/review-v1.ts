import { object, strings } from "./presetSchema";
export const review = object({ errors: strings, suggestions: strings });
export const reviewRules =
  "용도, 우선순위, 단계 순서, 할 일, 스킬과 권한을 함께 검토한다. 지침에서 특정 스킬을 요구하면 그 단계에 연결되어 있는지 확인한다. 실행 불가능한 충돌만 errors에 넣고 선택적인 개선은 suggestions에 넣는다. 단계 이름, 이유, 구체적인 수정 방법을 적는다. 지적할 것이 없으면 빈 배열로 둔다. 초안을 수정하지 않는다.";

export const reviewVersion = "review-v1";
