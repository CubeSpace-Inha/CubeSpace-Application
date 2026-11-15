import type { Envelope } from "./envelope";

// 패드 프로그램 ↔ core. core는 실물 패드와 가상 패드를 구분하지 않는다.
// 큐브 id는 패드가 붙인 고유 번호(지금은 MAC 뒤 4자리, 스냅샷 Cube.mac4와 같다).

export type Xy = [number, number]; // 패드 위 자리(mm)

export type PadCube = {
  id: string;
  xy: Xy | null; // null = 패드 밖
  link: "up" | "down";
  battPct: number | null;
};

export type PadToCore =
  | Envelope<"hello", { role: "pad"; padId: string; fw: string }>
  | Envelope<"sync", { cubes: PadCube[] }> // 연결 직후 · 재연결 때 전체 상태
  | Envelope<"cube", { id: string; xy: Xy | null }> // 놓기 · 옮기기(xy), 들기(null)
  | Envelope<"turn", { id: string; dir: "cw" | "ccw" }> // 90도 한 칸. cw = 오른쪽 = 다음
  | Envelope<"diag", { id: string; rssi: number | null; battPct: number | null }>;

// 큐브 8 × 8 LED (앱 설계 명세 4장). glyph: "1".."4" | "on" | "off" | 8줄 도안
export type LedCommand = {
  cubeId: string;
  glyph: string | string[];
  color: string; // #RRGGBB
  blink: boolean;
};

export type CoreToPad = Envelope<"led", LedCommand>;
