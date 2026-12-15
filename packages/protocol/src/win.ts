import type { Empty, Envelope, Result } from "./envelope";

// 열린 창 명령: 왼쪽 · 오른쪽 절반, 최소화 · 올리기, 항상 위, 닫기
export type WindowCommand = "left" | "right" | "min" | "minOnly" | "top" | "close";

// core ↔ win-driver(C#). win-driver는 상태가 없고 시키는 대로만 한다.
// 요청은 id를 붙이고, 응답은 같은 id의 result로 온다.

export type WinInfo = {
  hwnd: string; // 창 핸들(10진수 문자열)
  exe: string; // 실행 파일 이름(소문자, 예: notepad.exe). Mac은 번들 id
  app?: string; // 창 프로그램이 주는 앱 이름(Mac). C#은 보내지 않는다
  iconRgba?: string; // OS 앱 아이콘 8×8. 왼쪽 위부터 행 순서, 알파를 곱하지 않은 RGBA 16진수 512자
  title: string;
  minimized: boolean;
  elevated: boolean; // 그 창의 프로세스를 열지 못함(관리자 권한 창으로 본다)
  top: boolean; // 항상 위
  rect: [number, number, number, number]; // listWindows가 받은 모니터의 작업 영역 정규화 [x0, y0, x1, y1]. 그 모니터 밖이면 0~1을 넘는다(windowOpened는 주 모니터 기준)
  z: number; // 앞뒤 순서. 0 = 맨 앞
};

// listWindows가 실패할 때 창 프로그램(Mac)이 보내는 오류 글. core가 스냅샷 winIssue로 옮긴다
export const WIN_ERR_ACCESS = "손쉬운 사용 권한 없음";
export const WIN_ERR_NOID = "창 번호를 얻지 못함";

export type MonitorInfo = {
  no: number; // 1부터
  primary: boolean;
  work: [number, number, number, number]; // 작업 영역 x, y, 너비, 높이(물리 픽셀)
};

// rect = 모니터 작업 영역 정규화 [x0, y0, x1, y1] (스냅샷 Placement와 같은 모양)
export type LayoutItem = { hwnd: string; rect: [number, number, number, number] };
export type ItemResult = { hwnd: string; ok: boolean; error?: string };

export type CoreToWin =
  | Envelope<"listWindows", { monitor: number }> // → WinInfo[]. rect는 그 모니터(번호, listMonitors와 같음) 작업 영역 기준
  | Envelope<"listMonitors", Empty> // → MonitorInfo[]
  | Envelope<"applyLayout", { monitor: number; items: LayoutItem[]; raise?: string[] }> // → ItemResult[]. raise = 이번 배치에 새로 들어와 옮긴 뒤 맨 앞으로 올릴 창(items 안의 창)
  | Envelope<"cancelPlacement", { hwnds: string[] }> // → null. 이 창들의 지연 보정만 취소한다
  | Envelope<"command", { hwnd: string; cmd: WindowCommand; monitor: number }> // → null
  | Envelope<"launch", { exe: string; args: string[] }> // → null
  | Envelope<"appIcon", { hwnd: string }>; // → string | null. 그 창 앱의 아이콘 128px PNG base64(접두사 없음, core가 data URL로 만든다). 못 얻으면 null

// Dock 배지가 있는 앱. exe = 번들 id(WinInfo.exe와 같은 값), badge = 배지 숫자(숫자가 아닌 배지 "•"는 1)
export type AttentionApp = { exe: string; badge: number };

export type WinToCore =
  | Envelope<"hello", { role: "win" }>
  | Envelope<"result", Result>
  | Envelope<"windowOpened", WinInfo>
  | Envelope<"windowClosed", { hwnd: string }>
  // 지금 배지가 있는 앱 전체(Mac). 바뀔 때 보내고, 안 바뀌어도 2초마다 한 번 보낸다. 윈도 드라이버는 보내지 않는다
  | Envelope<"attention", { apps: AttentionApp[] }>
  // 알림 배너가 새로 떴다(Mac, 배너를 읽을 수 있을 때만)
  | Envelope<"banner", { exe: string }>;
