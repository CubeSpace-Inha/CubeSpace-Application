// 패드 게임. 패드 옆 버튼 더블클릭으로 들어가고, 게임 중 더블클릭은 다음 게임으로(마지막 게임이면 나온다).
// 규칙은 core(apps/core/src/games)에 있고, 여기에는 설정 화면과 core가 함께 쓰는 이름 · 기록 규칙만 둔다.
// 게임을 더하면 PAD_GAMES 끝에 줄을 더하고 core의 게임 목록(games/index.ts)에 같은 id로 규칙을 더한다.

// unit = 점수의 단위(설정 화면에 보이는 글)
export const PAD_GAMES = [
  { id: "breakout", name: "벽돌깨기", unit: "점" },
  { id: "dodge", name: "피하기", unit: "초" },
] as const;

// 난이도(모든 게임 공통): 설정 prefs.gameLevel이 0 ~ 2로 고른다
export const GAME_LEVELS = ["쉬움", "보통", "어려움"] as const;
export const DEFAULT_GAME_LEVEL = 1;

export const gameLevelOf = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v < GAME_LEVELS.length ? Math.floor(v) : DEFAULT_GAME_LEVEL;

// 게임 · 난이도별 최고 기록. 모르는 값(없음 · 음수 · 숫자가 아님)은 0
export function gameBestOf(best: Record<string, number[]> | undefined, id: string, level: number): number {
  const v = best?.[id]?.[level];
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

// 기록을 올린 새 값(원래 값은 건드리지 않는다). 기록보다 높지 않으면 그대로 돌려준다
export function withGameBest(
  best: Record<string, number[]> | undefined,
  id: string,
  level: number,
  score: number,
): Record<string, number[]> {
  const next = { ...best };
  if (score <= gameBestOf(best, id, level)) return next;
  const row = GAME_LEVELS.map((_, i) => gameBestOf(best, id, i));
  row[level] = Math.floor(score);
  next[id] = row;
  return next;
}
