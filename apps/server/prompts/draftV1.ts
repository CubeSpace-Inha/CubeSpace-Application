import {
  KEYWORD_MAX,
  NAME_MAX,
  PRIORITY_MAX,
  TASK_MAX,
  type DraftModel,
  type LibFrame,
  type WorkSize,
} from "@cubespace/protocol";
import type { DraftAsk, DraftPrompt } from "../src/llm";

// 그 크기의 고를 수 있는 틀(숨긴 틀은 새 초안에 쓰지 않는다)
const framesOf = (frames: LibFrame[], size: WorkSize) => frames.filter((f) => f.size === size && !f.hidden);

// 구조화 출력은 글자 수 · 개수 제한을 받지 않아 스키마에 쓰지 않고 draftFrom이 자른다
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

const schemaOf = (frames: LibFrame[], customStages: boolean, models?: DraftModel[]): Record<string, unknown> => ({
  type: "object",
  properties: {
    name: { type: "string" },
    frame: { type: "string", enum: frames.map((f) => f.id) },
    priorities: { type: "array", items: { type: "string" } },
    stages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          ...(customStages && { title: { type: "string" }, access: { type: "string", enum: ["read", "write"] } }),
          tasks: { type: "array", items: { type: "string" } },
          skills: { type: "array", items: { type: "string" } },
          ...(models && {
            model: { type: "string", enum: models.map((m) => m.model) },
            effort: { type: "string", enum: EFFORTS },
          }),
        },
        required: [
          ...(customStages ? ["title", "access"] : []),
          "tasks",
          "skills",
          ...(models ? ["model", "effort"] : []),
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["name", "frame", "priorities", "stages"],
  additionalProperties: false,
});

const frameLines = (frames: LibFrame[]) =>
  frames.map((f) => {
    const stages = f.stages
      .map(({ title, access }, i) => `${i + 1}. ${title}(${access === "read" ? "읽기" : "쓰기"})`)
      .join(" → ");
    return `- frame "${f.id}" (${f.name}): ${stages}`;
  });

function createDraftPrompt(customStages: boolean): DraftPrompt {
  return {
    version: customStages ? "draft-v2" : "draft-v1",
    ask(purpose, size, allFrames, allSkills, allModels): DraftAsk {
      const models = allModels?.length ? allModels : undefined;
      const small = !customStages && size === "small";
      const frames = framesOf(allFrames, size);
      const skills = allSkills.filter((s) => s.state !== "hidden" && s.state !== "revoked");
      const system = [
        "너는 사용자가 적은 용도에 맞는 프리셋 초안을 한국어로 만든다.",
        "프리셋은 틀(frame)을 하나 고르고, 그 틀의 과정마다 AI가 할 일을 적은 것이다.",
        "",
        "쓸 수 있는 틀과 과정(차례대로, 읽기/쓰기):",
        ...frameLines(frames),
        "",
        "규칙:",
        customStages
          ? "- 틀은 출발점이다. 용도에 맞는 개수와 순서로 단계를 만들고 각 단계의 이름(title)과 파일 권한(access)을 적는다. 할 일은 한 문장씩 쓴다."
          : "- stages는 고른 틀의 과정 수와 같은 개수로, 위 차례대로 하나씩 채운다.",
        "- 할 일은 그 과정의 권한 안에서만 적는다. 읽기 과정에는 파일을 고치거나 만드는 할 일을 넣지 않고, 살펴보기 · 정리 · 계획만 적는다. 쓰기 과정에서만 파일을 고치거나 만든다.",
        "- 모든 과정에 할 일을 하나 이상 적는다.",
        `- 글자 한도: 이름 ${NAME_MAX}자, 우선순위 ${PRIORITY_MAX}자, 할 일 ${small ? KEYWORD_MAX : TASK_MAX}자${small ? "(작은 작업의 할 일은 키워드로 짧게)" : ""}. 한도를 넘기지 않는다.`,
        "- 우선순위(priorities)는 이 용도에서 지킬 것을 짧은 말로 적는다.",
        ...(customStages
          ? [
              "- 사용자가 스킬을 지목하지 않아도 목록에서 용도에 맞는 스킬을 단계별로 고른다. 읽기 단계에는 읽기 전용 스킬만 넣는다.",
            ]
          : []),
        "- 스킬(skills)은 사용자 글에 있는 목록의 id만 쓴다. 맞는 것이 없으면 빈 배열로 둔다.",
        ...(models
          ? [
              "- 단계마다 모델(model)과 생각 세기(effort)를 고른다. 단계 난이도에 맞게 고른다. 읽기 · 정리는 빠른 모델과 낮은 세기, 설계 · 검토는 깊은 세기.",
              "- 모델은 사용자 글의 모델 목록에서만 고르고, 세기는 그 모델 줄에 적힌 것만 쓴다.",
            ]
          : []),
        "- 답은 주어진 스키마대로만 한다.",
      ].join("\n");
      const list = skills.length
        ? skills.map((s) => `${s.id} · ${s.name} · ${s.desc}${customStages ? " · " + s.access : ""}`).join("\n")
        : "(없음)";
      const modelList = models
        ? `\n\n모델 목록(model · 지원 세기):\n${models.map((m) => `${m.model} · ${m.efforts.join(", ") || "(없음)"}`).join("\n")}`
        : "";
      const user = `용도:\n${purpose}\n\n스킬 목록(id · name · desc):\n${list}${modelList}`;
      return { system, user, schema: schemaOf(frames, customStages, models) };
    },
  };
}
export const DRAFT_V1 = createDraftPrompt(false);
export const DRAFT_V2 = createDraftPrompt(true);
