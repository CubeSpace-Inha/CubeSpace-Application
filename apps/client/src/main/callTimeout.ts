import type { ApiMethod } from "@cubespace/protocol";

// core로 보낸 호출을 기다리는 시간(ms). 스킬 받기는 core가 45초에 스스로 끊으므로 그보다 길게 기다린다.
// 계정 둘은 앞의 계정 일(시작 때 읽기)을 기다린 뒤 제 일을 해 Codex 요청이 넷까지 줄을 선다. 요청마다 15초 한도라
// 15초 × 4에 여유를 더해 75초
export const callTimeout = (method: ApiMethod): number =>
  ["draftUsage", "reviseUsage", "reviewUsage"].includes(method)
    ? 210_000
    : ["installSkill", "guideLibrary", "setDefaultGuide"].includes(method)
      ? 60_000
      : method === "listAiModels" || method === "connectAccount" || method === "disconnectAccount"
        ? 75_000
        : 10_000;
