import type { Empty, Envelope, Result } from "./envelope";

// 열린 창 명령: 왼쪽 · 오른쪽 절반, 최소화 · 올리기, 항상 위, 닫기
export type WindowCommand = "left" | "right" | "min" | "minOnly" | "top" | "close";

// core ↔ win-driver(C#). win-driver는 상태가 없고 시키는 대로만 한다.
// 요청은 id를 붙이고, 응답은 같은 id의 result로 온다.

export type WinInfo = {
  hwnd: string; // 창 핸들(10진수 문자열)
  exe: string; // 실행 파일 이름(소문자, 예: notepad.exe)
  title: string;
  minimized: boolean;
  elevated: boolean; // 그 창의 프로세스를 열지 못함(관리자 권한 창으로 본다)
  top: boolean; // 항상 위
  rect: [number, number, number, number]; // listWindows가 받은 모니터의 작업 영역 정규화 [x0, y0, x1, y1]. 그 모니터 밖이면 0~1을 넘는다(windowOpened는 주 모니터 기준)
  z: number; // 앞뒤 순서. 0 = 맨 앞
};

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
  | Envelope<"applyLayout", { monitor: number; items: LayoutItem[] }> // → ItemResult[]
  | Envelope<"command", { hwnd: string; cmd: WindowCommand; monitor: number }> // → null
  | Envelope<"launch", { exe: string; args: string[] }>; // → null

export type WinToCore =
  | Envelope<"hello", { role: "win" }>
  | Envelope<"result", Result>
  | Envelope<"windowOpened", WinInfo>
  | Envelope<"windowClosed", { hwnd: string }>;
