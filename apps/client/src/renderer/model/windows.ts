import type { AppWindow, Cube, Snapshot } from "@cubespace/protocol";
import { APP_ICONS } from "../cube/appIcons";
import type { CubeInfo } from "../cube/CubeList";
import { cubeLine, cubePixels, NEUTRAL, onPad, winOf } from "./home";

// 스냅샷 → 창 화면에 그릴 값. 시안 pad-home.html의 renderBind · winRows 규칙.

export const MAX_ON = 4; // 패드 위 큐브 칸
export const PROGRAMS = Object.keys(APP_ICONS);

// 화면에 보이는 열린 창(사라진 창 제외)
const OPEN: AppWindow["status"][] = ["linked", "noResponse", "excluded", "minimized"];
const isOpen = (w: AppWindow) => OPEN.includes(w.status);

export const monitorName = (no: number) => (no === 1 ? "주 모니터" : `모니터 ${no}`);
export const winTitle = (w: AppWindow) => (w.title ? `${w.app} · ${w.title}` : w.app);

// 큐브 한 칸
export function cubeInfo(s: Snapshot, c: Cube): CubeInfo {
  const w = winOf(s, c);
  const state = !onPad(c) ? "out" : !w ? "empty" : w.status === "minimized" ? "off" : "bound";
  return {
    id: String(c.slot),
    name: c.name,
    pixels: cubePixels(s, c),
    color: cubeLine(s, c) ?? NEUTRAL,
    state,
    pct: Math.round(c.battPct ?? 0),
    win: w?.app,
  };
}

// 열린 창: 큐브에 묶인 창 먼저, 그다음 최소화 안 된 창
export function windowRows(s: Snapshot) {
  return s.windows
    .filter(isOpen)
    .map((w) => ({ w, cube: s.cubes.find((c) => c.name === w.owner) ?? null }))
    .sort(
      (a, b) =>
        Number(!a.cube) - Number(!b.cube) || Number(a.w.status === "minimized") - Number(b.w.status === "minimized"),
    );
}

export type SessionTab = "all" | "free";

// 창 세션 줄: all = 열린 창 전부, free = 맡은 큐브가 없고 쓸 수 있는(떠 있음 · 최소화) 창
export function sessionRows(s: Snapshot, tab: SessionTab) {
  const rows = windowRows(s);
  return tab === "all" ? rows : rows.filter((r) => !r.cube && (r.w.status === "linked" || r.w.status === "minimized"));
}

export function sessionTabs(s: Snapshot): [SessionTab, string][] {
  return [
    ["all", `전체 세션 · ${sessionRows(s, "all").length}`],
    ["free", `미배정 · ${sessionRows(s, "free").length}`],
  ];
}

// 줄 아래 상태 글. 위에서부터 먼저 맞는 것
export function sessionNote(
  w: AppWindow,
  cube: Cube | null,
): { text: string; tone: "cube" | "warn" | "dim" | "plain" } {
  if (w.status === "excluded") return { text: "관리자 권한으로 실행된 창은 옮길 수 없어요", tone: "warn" };
  if (w.status === "noResponse") return { text: "응답 없음", tone: "warn" };
  if (cube) return { text: `큐브 ${cube.name}${w.status === "minimized" ? " · 꺼짐" : ""}`, tone: "cube" };
  if (w.status === "minimized") return { text: "쓰지 않는 창 · 최소화됨", tone: "dim" };
  return { text: "쓰지 않는 창", tone: "plain" };
}
