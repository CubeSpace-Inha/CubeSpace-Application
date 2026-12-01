import type { AppWindow, Cube, Snapshot } from "@cubespace/protocol";
import { APP_ICONS, glyphPixels } from "../cube/appIcons";
import { ICON_ROWS, toPixels, type Pixels } from "../cube/led";

// 큐브 색과 앱 도안. 고르기 바와 새 화면이 같이 쓴다(옛 model/home.ts에서 떼어 옮김).

// 창 영역 색: 청록 · 분홍 · 주황 · 보라 순. AI 모드 큐브는 보라.
export const REGION = ["rgb(18 181 214)", "rgb(240 69 122)", "rgb(255 138 31)", "rgb(124 92 255)"];
export const AI = "rgb(124 92 255)";
export const NEUTRAL = "rgb(150 158 172)";

export const winOf = (s: Snapshot, c: Cube) => s.windows.find((w) => w.id === c.window) ?? null;
export const regionOf = (s: Snapshot, w: AppWindow | null) => (w ? s.layout.findIndex((p) => p.window === w.id) : -1);

// 큐브 테두리: 창 모드는 맡은 창의 영역 색, AI 모드는 보라
export function cubeLine(s: Snapshot, c: Cube): string | undefined {
  if (c.mode === "ai") return AI;
  return REGION[regionOf(s, winOf(s, c))];
}

export const appIcon = (app: string): Pixels =>
  APP_ICONS[app] ? glyphPixels(APP_ICONS[app]) : toPixels(ICON_ROWS.frame);
