import type { Guide } from "./guide";
import type { AiTemplate } from "./aiTemplate";
import type { PresetSettings } from "./presetSettings";
// 화면이 받는 상태 한 장(스냅샷). core가 만들어 화면(client)에 보낸다.
// "미정:" 주석은 팀이 정할 것.

import type { DraftPlan } from "./api";
import type { FrameInfo } from "./library";
import type { LedPic } from "./pic";

// ---- 패드

export type PadSession = "up" | "lost"; // lost = PC–패드 연결 끊김: 판정을 멈추고 창 · 배정은 그대로

// PC–패드는 USB로 연결한다(패드–큐브는 무선).
export type Pad = {
  session: PadSession;
  cells?: string; // 패드에 마지막으로 보낸 24 × 16 LED 그림(행 우선)
  fw: string; // 펌웨어 버전
  badSensors: number[]; // 고장 난 센서 번호
  hash?: string; // 패드 빌드 해시(16 hex 소문자). 아직 못 받았으면 없음
};

// ---- 큐브

export type Slot = 0 | 1 | 2 | 3 | 4 | 5; // 패드에 등록되는 큐브 자리 6칸

// 패드–큐브 무선이 끊긴 이유
export type DownReason = "link" | "dock" | "lowVolt" | "sleep"; // 무선 끊김 · 도크(충전 중) · 저전압 · 잠듦

export type BattLevel = "ok" | "low30" | "low10";

// 큐브 상태 기계. 문구 · 톤은 화면 쪽(renderer/model/status.ts)에서 붙인다.
export type CubeRunState =
  | "idle" // 미배정
  | "run" // 가동
  | "protected" // 보호(배정 해제 막힘)
  | "lifted" // 살짝 뜸: 자리와 배치는 그대로, 다시 닿으면 앞 상태로
  | "recog" // 재인식 대기
  | "hold" // 끊김 보류: 5초 안에 돌아오면 담당 유지
  | "protectedAway" // 보호 부재
  | "removed"; // 제거됨: 2초 안에 다시 올리면 되돌림

export type CubeMode = "window" | "ai"; // 모드는 큐브마다

// 큐브가 맡은 AI 작업. 실행 중에만 있고 저장하지 않는다. asked = 이번 작업에서 이미 물었다
export type AiPhase = "run" | "ask" | "done" | "halt" | "fail"; // 실행 · 묻는 중 · 끝 · 멈춤 · 실패
// 일하는 모습 한 줄. id는 Codex 항목의 id(접힌 앞 과정은 core가 지은 것)
export type AiFlow =
  | { id: string; kind: "say"; text: string } // 중간 말
  | {
      id: string;
      kind: "act";
      verb: "list" | "read" | "search" | "run" | "edit";
      text: string;
      busy: boolean;
      changes?: import("./aiHistory").AiFileChange[];
    } // 한 일
  | { id: string; kind: "skill"; skill: string; by: "self" | "user"; busy: boolean } // 스킬 파일을 읽음. skill = Skill.id
  | { id: string; kind: "end"; text: string } // 마지막 답
  | { id: string; kind: "prev"; text: string; result?: string }; // 끝난 앞 과정의 이름
export type AiStageRef = {
  key: string;
  title: string;
  access: "read" | "write";
  skills: string[];
  tasks?: string[];
  model?: string;
  effort?: string;
};
export type AiRun = {
  id?: string;
  questions?: import("./aiHistory").AiQuestion[];
  attachmentNames?: string[];
  runSettings?: PresetSettings;
  // 시킬 때 AI 창에서 고른 모델 · 세기. 단계 값보다 먼저 쓴다
  override?: Pick<PresetSettings, "model" | "effort">;
  phase: AiPhase;
  task: string;
  step: number;
  ask?: { q: string; d: string; kind?: "stage" };
  progression?: "review";
  asked?: true;
  usage: string; // 시킬 때의 전환 목록 줄(프리셋 id와 범위)
  stage: string;
  name: string; // 시킬 때의 프리셋 이름
  frame: string; // 시킬 때의 틀 id와 그 틀의 판(평가에 싣는다)
  frameVersion: number;
  stages: AiStageRef[]; // 시킬 때의 범위에 든 과정(권한은 틀의 것). 도는 중에 프리셋이 바뀌어도 이것으로 간다
  at: number; // stages에서 지금 과정의 자리
  flow: AiFlow[];
  error?: string; // fail의 까닭
  workDir: string; // 시킬 때의 작업 폴더. 도는 중에 설정의 폴더가 바뀌어도 이 작업은 끝까지 이것으로 일한다
  read: { id: string; version: number }[]; // 읽은 목록 스킬과 읽은 사본의 판(평가 대상)
  rated?: true; // 평가를 보냈다. 한 작업에 한 번
  conversation?: string; // 묶인 대화 번호. 없으면 이 작업 id가 대화 번호다
  context?: string; // 첫 단계 입력 앞에 붙일 같은 대화의 앞 내용
  suggestions?: string[] | "wait"; // 끝난 뒤 받은 다음 할 일. "wait" = 받는 중
  files?: import("./aiHistory").AiFileChange[];
};

// 일하는 중에 보내 줄 선 글. conversation = 넣을 때 보던 대화, note = 자동으로 보내지 않는 이유(거절 · 멈춤).
// 첨부 내용은 스냅샷에 싣지 않고(창마다 복사된다) core가 줄 id로 따로 쥔다. 여기에는 이름 · 크기만
export type AiQueued = {
  id: string;
  conversation: string;
  text: string;
  files?: { name: string; size: number }[];
  note?: string;
};

// 펌웨어 올리기 상태. queued = 차례 기다림 · sending = 조각 보내는 중(got/total) · confirming = 다 보내고 새 펌웨어 확정을 기다림
export type CubeOta = {
  state: "queued" | "sending" | "confirming" | "confirmed" | "rolledBack" | "failed";
  got?: number;
  total?: number;
  reason?: string; // rolledBack · failed일 때 한국어 이유
};

// 앱이 지켜보는 최신 큐브 빌드. ok가 거짓이면 reason에 까닭(폴더 없음 · 파일 없음 · 형식 틀림 등)
// history = 앱이 본 빌드 해시(16 hex) → 처음 본 파일 시각(ms). 최근 50개
export type FirmwareInfo = {
  dir: string;
  hash?: string;
  mtime?: number;
  ok: boolean;
  reason?: string;
  history?: Record<string, number>;
};

export type Cube = {
  slot: Slot;
  name: string; // A–F
  mac4: string; // MAC 뒤 4자리(구분용)
  link: "up" | "down";
  downReason?: DownReason; // link가 down일 때만
  battPct: number | null; // 못 읽으면 null
  battLevel: BattLevel;
  state: CubeRunState;
  mode: CubeMode;
  xy: [number, number] | null; // 패드 위 자리(mm). null = 패드 밖
  window: WindowId | null; // 창 모드에서 맡은 창
  icon: string; // 큐브 윗면 8 × 8 도안 키
  docked: boolean; // 도크에 있다
  charging: boolean; // 충전 중
  settings: CubeSetting[]; // 배정한 프리셋과 범위 한 쌍. 미배정이면 빈 배열
  current: number; // 이전 다중 배정 파일 호환용. 복원·배정 후에는 0
  reviewPreset?: string; // 다음 전체 작업의 단계별 확인을 선택한 프리셋
  ai?: AiRun; // 맡은 AI 작업. 저장하지 않는다
  conversation?: string | null; // 보는 AI 대화 번호. null = 새 대화. 저장하지 않는다
  queue?: AiQueued[]; // 일하는 중에 보낸 글(최대 5개). 저장하지 않는다
  effort: 0 | 1 | 2; // 생각 세기: 낮음 · 보통 · 높음
  effortEdit?: true; // 생각 세기를 고치는 중(윗면에 막대가 보인다). 저장하지 않는다
  sentScenes?: Record<number, number>; // 장면 → 올리기에 성공한 그림의 picKey. undefined = 모름(전부 지우기 뒤 다시 올린다)
  fwHash?: string; // 큐브 빌드 해시(16 hex 소문자). 아직 못 받았으면 없음. 저장하지 않는다
  ota?: CubeOta; // 펌웨어 올리기 진행. 저장하지 않는다
};

// ---- 용도

export type FrameId = string; // 틀 id(library.ts). 정해진 값이 아니라 라이브러리가 정한다
// 미검증 · 웹에 나감 · 설치 필요 · 업데이트 있음 · 보안 철회
export type UsageFlag = "unverified" | "web" | "needsInstall" | "update" | "revoked";
export type UsageStage = {
  key: string; // plan · design · implement · review …
  title: string; // 기획 …
  access: "read" | "write";
  provider: string; // 에이전트: claude-code · codex
  tasks: string[]; // 할 일
  skills: string[]; // 스킬 id
  model?: string; // 이 단계만의 모델. 없으면 프리셋 · Codex 기본값
  effort?: string; // 이 단계만의 생각 세기. 없으면 프리셋 · 큐브 세기
};
export type Usage = {
  runSettings?: PresetSettings;
  listOrder?: number; // 드래그로 정한 목록 안 순서
  inRotation?: boolean; // 이전 저장본에는 없어 기존 배정으로 초기화한다
  id: string;
  name: string; // 프리셋 이름(NAME_MAX자까지)
  purpose: string; // 사용자가 적은 용도 글
  frame: FrameId;
  priorities: string[]; // 일하는 태도
  customStages?: true; // 검토·확정한 단계는 자체 순서와 권한을 사용한다
  stages: UsageStage[];
  version: number; // 판. 같은 이름으로 다시 저장하면 1씩 오른다
  savedAt: number; // ms
  flags: UsageFlag[];
  led?: LedPic; // 이 프리셋이 도는 동안 큐브 윗면에 보일 그림
  plan?: DraftPlan; // 서버가 준 초안에서 저장했을 때의 출처. 평가에 싣는다
};
export type CubeSetting = { usage: string; stage: string }; // stage = UsageStage.key 또는 "all"

// ---- 창

export type WindowId = string;

export type WindowStatus =
  | "linked" // 연결됨
  | "minimized" // 최소화됨(제거됨)
  | "relaunchable" // 창은 사라졌지만 다시 열 수 있음
  | "gone" // 창 없음, 다시 열 수 없음
  | "excluded" // 관리자 권한 창이라 옮길 수 없음
  | "noResponse"; // 1초 안에 안 바뀜

export type AppWindow = {
  id: WindowId;
  app: string; // 프로그램 이름(APP_ICONS 키와 같게)
  title: string;
  site?: string; // 활성 탭이 기본 사이트 목록에 있을 때만
  icon?: LedPic; // 탭 파비콘 또는 설치된 앱에서 가져온 그림
  owner: string | null; // 맡은 큐브 이름
  status: WindowStatus;
  top?: boolean; // 항상 위
};

// 창 배치: rect = 조작 영역 정규화 [x0, y0, x1, y1]
// 분할 트리 대신 사각형 목록으로 정했다. 큐브를 뺐을 때 남은 창이 채우는 계산은 core가 한다.
export type Placement = {
  window: WindowId; // 칸 열쇠: 창 id 또는 AI 모드 큐브의 ai:<mac4>(cell.ts)
  rect: [number, number, number, number];
};

// ---- 스킬

// 프리셋 과정에 붙이는 스킬. 목록 = 앱에 든 검증 목록, pc = 내 PC에서 불러온 것
export type Skill = {
  id: string;
  name: string;
  desc: string;
  title?: string;
  category?: string;
  purpose?: string;
  example?: string;
  when?: string;
  options?: string[];
  features?: string[];
  strengths?: string[];
  limitations?: string[];
  source: "list" | "pc";
  url: string | null; // 목록 스킬의 출처(https://github.com/<repo>/tree/<commit>/<dir>). 내 PC 스킬은 null
  installed: boolean; // 앱 데이터 폴더에 받아 두었다
  access: "read" | "write";
  license: string | null;
  version: number; // 라이브러리의 판. 내 PC 스킬은 0
  state?: "hidden" | "revoked"; // 라이브러리가 숨기거나 철회한 스킬
};

// ---- 알림

export type Notice = { code: "iconFailed"; slot: Slot } | { code: "padLost" };

// 안 될 때 이유 한 줄. 정하는 것은 core, 글은 화면이 붙인다
export type NoticeKind = "noWindows" | "noSettings" | "oneSetting" | "full4" | "cantMove";
export type ReasonNotice = { slot: Slot; kind: NoticeKind; until: number }; // until = 사라질 시각(ms, Date.now 기준)

// ---- 설정

// 창 규칙(시안 설정 · 규칙). 프리셋은 뺐다.
export type Rules = {
  split2: "pos" | "half"; // 켜진 묶인 창 2개: 큐브 위치 따라 · 반반
  split3: "big" | "col"; // 3개: 큐브 자리대로(LayoutSimulator 규칙) · 세로 3칸
  split4: "grid" | "col"; // 4개: 큐브 자리대로(LayoutSimulator 규칙) · 세로 4칸
  lift: "min" | "close"; // 큐브를 내렸을 때 묶인 창
  stayMm: number; // 제자리로 볼 거리
  topSkip: boolean; // 항상 위 창은 묶지 않기
  skipApps: string[]; // 묶지 않을 앱
  order: "recent" | "fav"; // 고르는 창 순서
};

// 설정 화면의 값(rules 밖의 것)
export type Prefs = {
  dropBind: boolean; // 놓아서 묶기
  blockedSkills: string[]; // 이 기기에서 연결·실행하지 않을 스킬 ID
  askInstall: boolean; // 스킬을 깔기 전에 묻기
  webTools: boolean; // 웹에 나가는 도구 쓰기
  autoStart: boolean; // PC를 켤 때 함께 시작
  tray: boolean; // 창을 닫아도 위젯으로 남기(이름은 예전 트레이 그대로)
  usageLog: boolean; // 사용 기록 모으기
  padLed: number; // 패드 LED 밝기 5~100
  cubeLed: number; // 큐브 윗면 밝기 5~100(%). 큐브에는 단계 1 ~ 8(cubeBrightStep)로 간다
  workDir: string; // AI가 일할 작업 폴더. 빈 글 = 정하지 않음
  firmwareDir: string; // 펌웨어 저장소 폴더(<폴더>/build/cube_fw/cube_fw.ino.bin을 지켜본다). 빈 글 = 정하지 않음
  gameLevel: number; // 패드 게임 난이도(GAME_LEVELS 번호): 0 쉬움 · 1 보통 · 2 어려움
  gameBest: Record<string, number[]>; // 게임 id → 난이도별 최고 기록(길이 3). 이 PC에 저장한다
};

export type Settings = {
  rules: Rules;
  prefs: Prefs;
  favs: string[]; // 즐겨찾기 프로그램
};

// ---- 선 밀기

// 정해진 나누기의 경계선. 놓기 · 빼기 때 나누기가 새로 정해지고, 그 뒤 큐브 움직임은 선만 옮긴다(split.ts)
export type SplitLine = {
  axis: "x" | "y"; // x = 세로선(위치는 가로 비율)
  pos: number; // 조작 영역 0~1
  span: [number, number]; // 선이 닿은 구간(수직 축, 0~1)
  before: WindowId[]; // 선 앞(작은 쪽) 칸 열쇠(창 id 또는 ai:<mac4>)
  after: WindowId[]; // 선 뒤(큰 쪽) 칸 열쇠
};
export type SplitState = { lines: SplitLine[]; owner: Record<WindowId, string> }; // owner = 칸 열쇠 → 그 칸을 고정한 큐브 mac4

// ---- 큐브로 고르기

// window: id = 창 id 또는 "none"(묶지 않음), title = 창 제목(없으면 앱 이름), sub = 앱 이름, app = 앱 이름(아이콘용)
// usage: id = `${usage}|${stage}`(전환 목록 한 줄), title = 프리셋 이름, sub = 범위 글("전체 과정" 또는 "기획만" …)
// rect = 창 줄일 때 그 창의 자리(조작 모니터 작업 영역 정규화 [x0, y0, x1, y1]). 목록을 그 창 한가운데에 띄운다.
// 최소화 창 · 묶지 않음 줄 · 세팅 줄은 없다
export type PickerItem = {
  id: string;
  title: string;
  sub: string;
  app?: string;
  rect?: [number, number, number, number];
};
export type Picker = {
  slot: Slot; // 고르는 큐브
  kind: "window" | "usage";
  items: PickerItem[];
  index: number; // 강조 자리
  level: -2 | -1 | 0 | 1 | 2; // 그 큐브의 다이얼 단계. 0 = 세워 둠: 넘기기를 멈추고 1 s 뒤 확정한다(그 안에 다시 돌리면 이어 고른다)
  until: number; // 0이 아니면 다음 칸으로 넘어갈 시각, 0이면 확정할 시각(ms, Date.now 기준)
};

// ---- 계정

// 창 프로그램이 창을 못 읽는 까닭: 손쉬운 사용 권한 없음 · 이 macOS에서는 창 번호를 못 얻음
export type WinIssue = "access" | "unsupported";

// ChatGPT 계정 연결(로그인은 PC의 Codex가 맡는다). 이메일 · 토큰은 싣지 않고, 저장하지 않는다
export type Account = {
  state: "none" | "off" | "wait" | "on"; // Codex 없음 · 연결 안 됨 · 로그인 기다림 · 연결됨
  plan: string | null; // 요금제(연결됐을 때만)
};

// ---- 한 장

// 사용자가 바꾼 LED 그림. 장면 번호(저장 장면)와 앱 이름이 키
export type LedCustom = { scenes: Record<number, LedPic>; apps: Record<string, LedPic> };
// 큐브에 그림을 올리는 진행. 저장하지 않는다
export type LedSync = { cubeId: string; scene: number; state: "sending" | "ok" | "failed"; code?: number };

export type Snapshot = {
  pad: Pad;
  firmware?: FirmwareInfo; // 펌웨어 폴더를 정했을 때만
  cubes: Cube[];
  discovered?: string[]; // 패드에 연결된 미등록 큐브 ID. 저장하지 않는다
  windows: AppWindow[];
  appIconCatalog?: Record<string, LedPic>; // 라이브러리에서 받은 도안 중 번들과 다른 항목
  layout: Placement[];
  split: SplitState | null; // 배치에 든 창이 있으면 선과 칸 주인(창 하나면 선 없음). 없으면 null
  pushLimit: { line: number } | null; // 선(split.lines 번호)이 밀 수 있는 끝에 걸려 큐브가 더 밀고 있을 때
  skills: Skill[];
  frames: FrameInfo[]; // 쓸 수 있는 틀(숨긴 것 포함). 지시문 본문은 core에만 있다
  usages: Usage[];
  aiTemplates: AiTemplate[];
  defaultGuide?: Guide;
  settings: Settings;
  notices: Notice[];
  // 창을 둘 모니터(1부터). 못 읽으면 count 0. work = 창 어댑터가 알려 준 그 모니터의 작업 영역(MonitorInfo.work 그대로), 못 읽으면 null
  monitor: { no: number; count: number; work: [number, number, number, number] | null };
  // 장치 추가 중일 때만 값이 있다: 등록할 큐브 수와 이번에 등록한 슬롯(순서대로). 확인점에 올린 순서로 core가 등록한다
  pairing: { total: number; done: Slot[] } | null;
  notice: ReasonNotice | null; // 안 될 때 이유. 2.5초 뒤 core가 지운다
  picker: Picker | null; // 큐브를 돌려 고르는 중일 때만 값이 있다. 정하는 것은 core, 화면은 그리기만 한다
  account: Account; // ChatGPT 계정. core가 Codex에 물어 채운다
  cloud: { on: boolean; share: boolean }; // 서버를 쓰는가 · 사용 기록 모으기 동의를 서버에 보냈는가
  winIssue: WinIssue | null; // 창 프로그램이 창을 못 읽는 까닭. 문제가 없으면 null
  led: LedCustom;
  ledSync: LedSync[];
};
