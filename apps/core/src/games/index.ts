import { titleCells } from "./common";
import { breakout } from "./breakout";
import { dodge } from "./dodge";
import type { PadGame } from "./types";

// 고르기 화면에서 큐브를 돌려 넘기는 순서. protocol의 PAD_GAMES와 같은 순서 · 같은 id여야 한다(시험이 맞춰 본다)
export const GAMES: PadGame[] = [breakout, dodge];

// 고르기 화면 한 장: 게임 그림 앞에 타이틀 글자(둘레는 검게)
export const selectCells = (game: PadGame) => titleCells(game.preview, game.title);

// 시작 화면에서 두드린 뒤 1초 동안 패드에 띄우는 "START"(흰 글자, 둘레는 검게)
export const startCells = () => titleCells(".".repeat(24 * 16), ["START"]);

export type { Face, PadGame, Run } from "./types";
