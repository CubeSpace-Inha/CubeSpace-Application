import { object, string, strings } from "./presetSchema";
import { NAME_MAX, TASK_MAX } from "@cubespace/protocol";
const stageSkillRule =
  "용도와 할 일을 스킬 설명과 대조해 필요한 스킬만 단계에 연결한다. 조건이 있으면 할 일에 스킬 이름과 사용 조건을 함께 적는다.";

const nullable = (schema: object) => ({ anyOf: [schema, { type: "null" }] });
const stageEdit = object({
  key: string,
  title: nullable(string),
  access: nullable({ type: "string", enum: ["read", "write"] }),
  tasks: nullable(strings),
  skills: nullable(strings),
  removeSkillIds: nullable(strings),
});
export const revision = object({
  reply: string,
  name: nullable(string),
  purpose: nullable(string),
  priorities: nullable(strings),
  stageEdits: { type: "array", items: stageEdit },
  removeKeys: strings,
  stageOrder: nullable(strings),
});
export const reviseRules = `현재 초안과 대화 순서에 따라 마지막 요청만 반영한다. 수동 편집한 필드를 보존한다.
대화에 stageKey가 있으면 그 메시지를 보낼 때 선택한 단계다. 이전 대화와 현재 초안을 모두 참고한다. 모호하면 reply에서 어느 단계를 뜻하는지 질문하고 모든 변경을 비운다. 수정했다면 reply에 바뀐 단계 이름과 내용을 적는다.
name, purpose, priorities와 stageEdits의 title, access, tasks, skills는 바뀔 필드만 채우고 나머지는 null이다.
기존 단계는 현재 key로 수정한다. 새 단계는 임시 key와 모든 필드를 넣는다. 삭제는 removeKeys에 명시한다.
추가나 순서 변경 시 stageOrder에 최종 단계 key 전부를 순서대로 적고, 순서를 유지하면 null을 쓴다.
${stageSkillRule}
새 단계에는 필요한 스킬을 자동 연결한다. 기존 단계는 지침만 고치면 연결을 유지한다. skills에는 추가할 id만 넣고, 사용자가 명시적으로 연결 해제를 요청한 id만 removeSkillIds에 적는다.
스킬은 목록의 id 중에서만 고른다. 쓰기가 필요하면 해당 단계의 권한 변경을 제안하고 reply에 밝힌다.
이름은 ${NAME_MAX}자, 우선순위는 16자, 할 일은 ${TASK_MAX}자 이내로 적는다.`;

export const reviseVersion = "revise-v1";
