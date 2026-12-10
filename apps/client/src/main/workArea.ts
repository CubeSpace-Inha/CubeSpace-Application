import { screen, type Rectangle } from "electron";
import type { Snapshot } from "@cubespace/protocol";

// 고른 모니터(work = 창 어댑터가 준 물리 픽셀 작업 영역)가 놓인 화면의 작업 영역(DIP). 없으면 주 화면
export function workArea(work: Snapshot["monitor"]["work"]): Rectangle {
  if (!work) return screen.getPrimaryDisplay().workArea;
  let rect: Rectangle = { x: work[0], y: work[1], width: work[2], height: work[3] };
  if (process.platform === "win32") rect = screen.screenToDipRect(null, rect);
  return screen.getDisplayMatching(rect).workArea;
}
