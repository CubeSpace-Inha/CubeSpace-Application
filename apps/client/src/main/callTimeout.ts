import type { ApiMethod } from "@cubespace/protocol";

// core로 보낸 호출을 기다리는 시간(ms). 스킬 받기는 core가 45초에 스스로 끊으므로 그보다 길게 기다린다.
// 계정 둘은 core가 Codex를 띄우고 요청마다 15초까지 기다리므로(앞의 계정 일이 끝나기를 기다리기도 한다) 45초
export const callTimeout = (method: ApiMethod): number =>
  method === "installSkill" ? 60_000 : method === "connectAccount" || method === "disconnectAccount" ? 45_000 : 10_000;
