import type { ApiMethod } from "@cubespace/protocol";

// core로 보낸 호출을 기다리는 시간(ms). 스킬 받기는 core가 45초에 스스로 끊으므로 그보다 길게 기다린다
export const callTimeout = (method: ApiMethod): number => (method === "installSkill" ? 60_000 : 10_000);
