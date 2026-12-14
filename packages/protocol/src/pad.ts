import type { Empty, Envelope } from "./envelope";
import type { LedPic } from "./pic";

// 패드 프로그램 ↔ core. core는 실물 패드와 가상 패드를 구분하지 않는다.
// 큐브 id는 패드가 붙인 고유 번호(지금은 MAC 뒤 4자리, 스냅샷 Cube.mac4와 같다).

export type Xy = [number, number]; // 패드 위 자리(mm)

// 살짝 뜬 큐브가 적외선을 더 내는 시간(초). 지나면 패드가 xy: null을 보낸다(core는 세지 않는다)
export const LIFT_HOLD_SEC = 3;

// 큐브 다이얼 단계: 놓은 방향이 0, 조금 돌리면 ±1, 많이 돌리면 ±2(+ = 오른쪽 = 다음). 바뀔 때만 온다
export type DialLevel = -2 | -1 | 0 | 1 | 2;

// docked · charging은 없으면 거짓이다
export type PadCube = {
  id: string;
  xy: Xy | null; // null = 패드 밖
  link: "up" | "down";
  battPct: number | null;
  docked?: boolean; // 도크에 있다
  charging?: boolean; // 충전 중
  lifted?: boolean; // 살짝 뜸: 바닥 스위치는 떨어졌지만 적외선은 아직 잡힌다
  lowVolt?: boolean; // 저전압
  asleep?: boolean; // 잠듦
};

export type PadToCore =
  | Envelope<"hello", { role: "pad"; padId: string; fw: string }>
  | Envelope<"sync", { cubes: PadCube[] }> // 연결 직후 · 재연결 때 전체 상태
  | Envelope<"cube", { id: string; xy: Xy | null; lifted?: true }> // 놓기 · 옮기기(xy), 살짝 뜸(lifted), 빼기(null). 연결은 바꾸지 않는다
  | Envelope<"dial", { id: string; level: DialLevel }> // 셔틀 다이얼. 넘기기는 core가 한다
  | Envelope<"tap", { id: string }> // 두 번 두드림
  | Envelope<"tap1", { id: string }> // 한 번 두드림(두 번째를 0.6 s 기다린 뒤 확정)
  | Envelope<"tap3", { id: string }> // 세 번 두드림
  // 빌드 해시(16 hex 소문자). target "pad" = 패드 자신, "cube" = 그 큐브
  | Envelope<"version", { target: "pad"; hash: string } | { target: "cube"; cubeId: string; hash: string }>
  | Envelope<"otaProgress", { cubeId: string; got: number; total: number }> // 펌웨어 올리기 진행(조각 바이트)
  // confirmed = 새 펌웨어가 떠서 확정 · rolledBack = 큐브가 되돌림 · failed = 올리지 못함(reason = 이유 문구)
  // confirmedCubeId = 확정을 알린 큐브(MAC에서 나온 id라 안 올 수도 있다)
  | Envelope<
      "otaResult",
      { cubeId: string; result: "confirmed" | "rolledBack" | "failed"; reason?: string; confirmedCubeId?: string }
    >
  | Envelope<"padButton", Empty> // 패드 옆 버튼 짧게 누름: 큐브로 다루는 모니터를 다음 것으로
  // 그 큐브의 표시를 모두 싣는다: core는 없는 표시를 거짓으로 읽는다(B 줄 하나가 저전압 · 도크를 지우지 않게)
  | Envelope<
      "diag",
      {
        id: string;
        rssi: number | null;
        battPct: number | null;
        docked?: boolean;
        charging?: boolean;
        lowVolt?: boolean;
        asleep?: boolean;
      }
    >
  | Envelope<"picResult", { cubeId: string; scene: number; code: number }> // code는 PIC_CODE
  // usbRttMs = USB 시리얼 왕복(echo, 2초마다), placeMs = 놓은 큐브를 식별하기까지(놓을 때마다)
  | Envelope<"stats", { usbRttMs?: number; placeMs?: number }>
  // 적외선 센서 77칸(mV). core가 sensors on을 보낸 동안만, 패드 프레임(50 ms)마다. peak = 켠 뒤 칸마다 최댓값
  | Envelope<"sensors", { mv: number[]; peak: number[] }>;

// 큐브 8 × 8 LED. glyph: "1".."9" | "on" | "off" | "?" | "none" | 8줄 도안
// "none" = 빈 도안: 큐브가 미지정 눈을 그린다
export type LedCommand = {
  cubeId: string;
  glyph: string | string[];
  color: string; // #RRGGBB
  blink: boolean;
};

// find = 큐브 찾기: 그 큐브의 윗면을 깜빡이게 한다
// padFrame = 패드 24 × 16 LED 한 판(칸마다 한 글자, 행 우선)
// error = 큰 에러 표시(윗면 테두리 빨강 깜빡임) 켬 · 끔
// padBright = 패드 LED 밝기(%, 0~100). 설정 prefs.padLed. 100이 원래 밝기
// cubeBright = 큐브 윗면 밝기 단계(1 ~ 8). 설정 prefs.cubeLed(%)를 단계로 바꿔 보낸다. 8이 원래 밝기
export type CoreToPad =
  | Envelope<"led", LedCommand>
  | Envelope<"find", { cubeId: string; glyph?: string[] }> // glyph = 깜빡일 8줄 도안(큐브 이름 글자). 없으면 켬 도안
  | Envelope<"rescan", Empty> // 무선 큐브를 다시 찾는다. 목록은 sync로 온다
  | Envelope<"padFrame", { cells: string }>
  | Envelope<"padBright", { pct: number }>
  | Envelope<"cubeBright", { step: number }>
  | Envelope<"sensors", { on: boolean }> // 센서 값 보내기 켬 · 끔(설정 > 테스트)
  | Envelope<"error", { cubeId: string; on: boolean }>
  // 그림은 바이트가 아닌 LedPic으로 보낸다: pad-usb가 방향만큼 돌린 뒤 인코딩한다
  | Envelope<"pic", { cubeId: string; scene: number; pic: LedPic }>
  | Envelope<"picClear", { cubeId: string; scene: number }> // scene 255 = 모두
  // 펌웨어 올리기: pad-usb가 path의 .bin을 읽어 sha256과 맞는지 보고 큐브에 올린다
  | Envelope<"otaStart", { cubeId: string; path: string; sha256: string }>
  | Envelope<"otaCancel", { cubeId: string }>;

// 큐브 윗면 밝기 단계 수(펌웨어 CP_BRIGHT_STEPS). 큐브 화면 채널 최고값이 8이라 단계마다 정확히 1씩 달라진다.
// ESP32-S3-Matrix는 밝으면 금방 뜨거워져(Waveshare 경고) 8단계가 원래 밝기이고 더 밝게는 없다
export const CUBE_BRIGHT_STEPS = 8;
// 설정 %(5 ~ 100) → 가장 가까운 단계, 단계 → 그 눈금의 %
export const cubeBrightStep = (pct: number): number =>
  Math.min(CUBE_BRIGHT_STEPS, Math.max(1, Math.round((pct * CUBE_BRIGHT_STEPS) / 100)));
export const cubeBrightPct = (step: number): number => Math.round((step * 100) / CUBE_BRIGHT_STEPS);
