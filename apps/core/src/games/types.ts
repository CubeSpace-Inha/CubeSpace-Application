import type { Xy } from "@cubespace/protocol";

// 패드 게임의 틀. 게임을 더할 때는 이 틀에 맞춰 만들고 games/index.ts의 GAMES 끝에 더한다(id는 protocol PAD_GAMES와 같게).
// 게임은 시간이나 장치를 모른다: padLink가 100 ms마다 step을 부르고, 큐브 자리와 두드림만 넣어 준다.

export type Face = { glyph: string | string[]; color: string; blink: boolean }; // 큐브 윗면 8 × 8

// 게임 한 판(상태는 안에 숨긴다)
export type Run = {
  level: number; // 이 판의 난이도(GAME_LEVELS 번호)
  tap(n: 1 | 3): void; // 한 번 두드림(시작 · 발사) · 세 번 두드림(처음부터)
  step(xy: Xy | null): void; // 한 틱. xy = 게임을 하는 큐브의 자리(패드 밖이면 null)
  cells(xy: Xy | null): string; // 패드 24 × 16 그림(행 우선, 칸마다 한 글자)
  face(best: number, newBest: boolean): Face; // 큐브 윗면. best = 이 난이도의 최고 기록, newBest = 이번 판이 그 기록을 넘었다
  score(): number;
  over(): boolean;
  fresh(): boolean; // 아직 시작 전인 준비 화면(최고 기록 · 난이도를 보인다). 난이도는 이때만 바꾼다
};

// 고르기 화면: preview = 배경이 되는 패드 그림(24 × 16, 행 우선, 칸마다 한 글자), title = 그 앞에 흰 글자로 얹는 영문 타이틀
// (줄마다 대문자 5글자까지, 둘레는 검게 딴다. common.ts titleCells)
export type PadGame = { id: string; title: readonly string[]; preview: string; start(level: number): Run };
