import type { Cube } from "./snapshot";

// 배치 칸의 열쇠(Placement.window · SplitState.owner · SplitLine.before/after). 창 모드 큐브는 맡은 창 id,
// AI 모드 큐브는 ai:<mac4>다. AI 칸에는 앱이 AI 창을 띄우므로 창 어댑터로는 보내지 않는다

export const aiCell = (mac4: string) => `ai:${mac4}`;
export const isAiCell = (id: string) => id.startsWith("ai:");
export const cellOf = (c: Pick<Cube, "mode" | "mac4" | "window">): string | null =>
  c.mode === "ai" ? aiCell(c.mac4) : c.window;
