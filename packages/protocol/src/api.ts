import type { AiConversation, AiConversationPage } from "./aiHistory";
import type { AiAttachment } from "./aiAttachment";
import type { AiApproval } from "./ai";
import type { Guide, GuideCommand, GuideShelf } from "./guide";
import type { FeedbackItem, SampleWhy } from "./cloud";
import type { AiModel, AiRunOptions, PresetSettings } from "./presetSettings";
import type { LedPic } from "./pic";
import type { CubeMode, CubeSetting, FrameId, Prefs, Rules, Slot, Snapshot, UsageFlag } from "./snapshot";

export type SkillLikeCounts = Record<string, number>;

export type WorkSize = "big" | "small"; // 큰 작업(여러 과정) · 작은 작업(한 과정)

// 화면 ↔ core 경계. 화면은 이 인터페이스로만 상태를 받는다.
// 앱은 preload의 window.cubeSpace(core 중계)를, 테스트는 견본으로 도는 가짜(client test/fakeApi.ts)를 쓴다.
// 조작(설정 바꾸기 등)은 화면을 옮기면서 필요한 것만 더한다. 결과는 onSnapshot으로 다시 온다.
export type CubeSpaceApi = {
  getSnapshot(): Promise<Snapshot>;
  onSnapshot(listener: (s: Snapshot) => void): () => void; // 돌려받은 함수로 구독을 끊는다
  setMode(slot: Slot, mode: CubeMode): Promise<void>; // 맡은 창은 모드를 바꿔도 기억한다
  rescanDevices(): Promise<void>;
  findDevice(id: string): Promise<void>; // 등록 여부와 관계없이 지금 연결된 큐브를 깜빡인다
  // 큐브를 돌려 고를 때와 같은 규칙으로 창을 바꾼다(앞 창은 최소화). null = 묶지 않음. 후보가 아닌 창 · 창 모드가 아닌 큐브는 거절
  setCubeWindow(slot: Slot, window: string | null): Promise<void>;
  findCube(slot: Slot): Promise<void>; // 그 큐브의 윗면을 깜빡이게 한다. 무선이 끊겼거나 패드가 없으면 거절
  // 용도
  listAiModels(refresh?: boolean): Promise<AiModel[]>; // core가 세션 동안 기억한다. refresh면 다시 읽는다
  draftUsage(purpose: string, size: WorkSize, settings?: PresetSettings): Promise<UsageDraft>; // 용도 글로 만든 초안(저장하지 않는다)
  reviseUsage(draft: UsageDraft, messages: PresetMessage[]): Promise<PresetRevision>;
  reviewUsage(draft: UsageDraft, id?: string, version?: number): Promise<PresetReview>;
  saveUsage(draft: UsageDraft, id?: string, reviewToken?: string): Promise<string>; // 프리셋 id. id가 있으면 그 프리셋을 고쳐 판을 올린다. 다른 프리셋과 이름이 같으면 거절
  guideLibrary(command: GuideCommand): Promise<GuideShelf>;
  setDefaultGuide(guide: Guide | null): Promise<void>;
  saveAiTemplate(name: string, draft: UsageDraft): Promise<void>;
  deleteUsage(id: string): Promise<void>; // 큐브 전환 목록에서도 뺀다
  setPresetInRotation(id: string, enabled: boolean, before?: string | null): Promise<void>;
  addCubeSetting(slot: Slot, setting: CubeSetting): Promise<void>; // 이 프리셋과 범위로 기존 배정을 교체한다
  selectCubePreset(slot: Slot, usage: string, stage?: string): Promise<void>; // 모드를 유지하고 현재 AI 프리셋을 고른다
  removeCubeSetting(slot: Slot, usage: string): Promise<void>; // 그 프리셋의 줄을 모두 전환 목록에서 뺀다(프리셋은 남는다)
  // 스킬
  syncSkillLikes(publicFavorites: string[]): Promise<SkillLikeCounts | null>;
  setSkillBlocked(id: string, blocked: boolean): Promise<void>;
  installSkill(id: string): Promise<void>; // 목록 스킬을 받아 둔다. 받은 파일이 목록과 다르거나 받지 못하면 거절. 이미 받았거나 받는 중이면 다시 받지 않는다
  importLocalSkills(): Promise<number>; // 내 PC(~/.claude/skills)의 스킬을 불러온다. 불러온 개수
  // 창 화면(창 배정은 큐브를 돌려 고르거나 큐브 정보 창의 창 변경(setCubeWindow)으로 한다)
  setMonitor(no: number): Promise<void>;
  // 설정 화면
  setRules(patch: Partial<Rules>): Promise<void>;
  setPrefs(patch: Partial<Prefs>): Promise<void>;
  // LED 그림
  setScenePic(scene: number, pic: LedPic | null): Promise<void>; // null = 기본으로. 저장 장면이 아니면 거절
  setAppPic(app: string, pic: LedPic | null): Promise<void>; // null = 기본으로
  resendScenes(): Promise<void>; // 모든 큐브의 sentScenes와 올리기 실패 표시를 비워 그림을 처음부터 다시 올리게 한다
  startPairing(): Promise<number>; // 장치 추가 시작: 켜진 미등록 큐브 수(빈 슬롯 수까지)를 돌려준다. 0이면 시작하지 않는다
  stopPairing(): Promise<void>; // 장치 추가 끝. 이미 등록한 큐브는 남는다
  updateCube(slot: Slot): Promise<void>; // 그 큐브에 최신 펌웨어를 올린다. 붙어 있지 않거나 올릴 펌웨어가 없으면 거절
  updateAllCubes(): Promise<void>; // 붙어 있고 해시를 알며 최신과 다른 큐브를 차례로 올린다
  unregisterCube(slot: Slot): Promise<void>; // 맡던 창은 담당 없는 창이 되고 슬롯이 빈다
  // AI 작업(core에 데이터 폴더가 없으면 견본 흐름. 큐브 윗면 두드림과 같은 규칙은 ai.ts)
  // 글 · 계정 연결 · 작업 폴더가 있고, AI 모드 · 패드 위 · 연결됨 · 일하지 않는 중 · 담은 프리셋이 있을 때만. 아니면 이유와 함께 거절.
  // conversation = 보낼 때 화면이 보던 대화(null = 새 대화). 주면 큐브가 그사이 다른 대화를 보게 됐을 때 거절한다
  startAi(
    slot: Slot,
    task: string,
    options?: AiRunOptions,
    files?: AiAttachment[],
    conversation?: string | null,
  ): Promise<void>;
  listAiConversations(query: string, page: number): Promise<AiConversationPage>;
  getAiConversation(id: string): Promise<AiConversation>;
  deleteAiConversation(id: string): Promise<void>; // 진행 중인 작업이 있으면 거절. 보던 큐브는 새 대화로 돌아간다
  openAiConversation(slot: Slot, id: string | null): Promise<void>; // 큐브가 볼 대화를 정한다. null = 새 대화. 일하는 중이면 그대로 둔다
  // 일하는 중 보낸 글을 지금 보는 대화에 줄 세운다(5개까지). 첨부 내용은 core가 따로 쥔다. conversation은 startAi와 같다
  queueAi(slot: Slot, text: string, files?: AiAttachment[], conversation?: string | null): Promise<void>;
  unqueueAi(slot: Slot, id: string): Promise<AiAttachment[]>; // 줄을 빼고 그 줄의 첨부를 돌려준다(입력칸으로 꺼내기)
  sendQueuedAi(slot: Slot, id: string): Promise<void>; // 그 줄로 바로 시작하고 성공하면 뺀다. 시작 규칙은 startAi와 같다
  askAi(slot: Slot, runId: string, text: string, files?: AiAttachment[]): Promise<void>;
  setAiProgression(slot: Slot, review: boolean): Promise<void>;
  stopAi(slot: Slot): Promise<void>; // 돌거나 묻는 중인 작업을 멈춘다. 없으면 그대로
  answerAi(slot: Slot, yes: boolean, expected?: AiApproval): Promise<void>; // 화면이 본 질문이 바뀌면 거절
  // 작업이 건드린 파일. 폴더는 화면이 주지 않고 core가 그 작업 기록의 workDir로 찾아 실경로로 검사한다
  // 작업 폴더 안 일반 파일의 실경로. 앱 main이 받아 OS 기본 앱으로 열고, reveal이면(Office) 폴더에서 골라 보이기만 한다
  resolveAiFile(runId: string, path: string): Promise<{ path: string; reveal: boolean }>;
  readAiFile(runId: string, path: string): Promise<string>; // .md · .markdown만, 1MB까지(미리보기)
  existingAiFiles(runId: string, paths: string[]): Promise<string[]>; // 앞 50개 가운데 검사를 통과하는 경로만
  // ChatGPT 계정(로그인은 PC의 Codex가 맡는다)
  connectAccount(): Promise<string>; // 로그인을 시작한다. core는 열 주소를 주고, 앱 main이 그 주소를 시스템 브라우저로 연 뒤 화면에는 ""을 넘긴다
  disconnectAccount(): Promise<void>; // 로그인을 기다리는 중이면 그만두고, 연결됐으면 끊는다
  // 스킬 평가 · 동의
  sendFeedback(slot: Slot, items: FeedbackItem[]): Promise<void>; // 끝났거나 실패한 작업이 읽은 스킬만, 한 작업에 한 번. 서버를 쓰지 않으면 거절
  setShare(on: boolean): Promise<void>; // 사용 기록 모으기가 꺼져 있으면 켜기를 거절
  // 설정 > 테스트(진단). 측정값은 저장하지 않고 스냅샷에도 싣지 않는다: 화면이 열려 있는 동안만 묻는다
  getDiag(): Promise<Diag>;
  setTest(test: DiagTest): Promise<void>; // 화면을 떠나면 { led: "off", sensors: false }로 끈다
};

// ---- 진단(설정 > 테스트)

// 최근 측정의 마지막 · 평균 · 최대(ms)와 개수
export type DiagStat = { last: number; avg: number; max: number; n: number };
// padPipe · winPipe = core ↔ 패드 · 창 프로그램 pipe 왕복(1초마다 ping)
// usb = pad-usb ↔ 패드 USB 시리얼 왕복(echo 줄, 패드 펌웨어 50 ms 틱 포함)
// react = 패드 프로그램이 큐브 자리를 알린 뒤 core가 창 배치를 보내기까지
// layout = 창 배치 요청 → 창 프로그램 답
// place = 큐브를 놓은 뒤(빛 · 무선 놓임 중 먼저 온 것) pad-usb가 어느 큐브인지 정해 자리를 알리기까지
// padLed = 창 배치 답 → 새 배치를 담은 패드 그림을 보내기까지(창 자리는 주기로 읽는다)
export type DiagKey = "padPipe" | "winPipe" | "usb" | "react" | "layout" | "place" | "padLed";
export type Diag = {
  stats: Record<DiagKey, DiagStat | null>;
  sensors: number[] | null; // 패드 적외선 센서 7 × 11칸(mV, 행 우선). 센서 테스트를 켠 동안만
  sensorPeak: number[] | null; // 센서 테스트를 켠 뒤 칸마다 최댓값. 패드의 모든 프레임(50 ms)을 반영한다
};
// LED 테스트: colors = 패드에 여섯 색 띠, cycle = 패드 전체가 1초마다 색을 바꿈, white = 흰색 숨쉬기, cubes = 연결된 큐브 윗면 8 × 8칸 전체 흰색
export type LedTest = "off" | "colors" | "cycle" | "white" | "cubes";
export type DiagTest = { led: LedTest; sensors: boolean };

export type DraftPlan = { id: string; promptVersion: string; hash: string }; // 서버 초안의 출처와 받을 때의 내용 해시

// 화면이 보내는 프리셋 초안. 맡는 AI(provider) · 판 · 저장 시각은 core가 채운다(단계 파일 본문은 실행할 때 만든다)
export type UsageDraft = {
  runSettings?: PresetSettings;
  name: string;
  purpose: string;
  frame: FrameId;
  priorities: string[];
  flags: UsageFlag[];
  led?: LedPic;
  stages: {
    key: string;
    title: string;
    access: "read" | "write";
    tasks: string[];
    skills: string[];
    model?: string;
    effort?: string;
  }[];
  from?: "server" | "sample"; // 초안 출처. 저장하지 않는다
  why?: SampleWhy; // 견본일 때의 까닭
  plan?: DraftPlan; // 서버 초안일 때만
};

export type PresetMessage = { who: "a" | "u"; text: string; stageKey?: string };
export type PresetRevision = { draft: UsageDraft | null; reply: string };
// apply는 앱이 바로 고칠 수 있는 항목, ask는 사용자의 답이 필요한 항목
export type ReviewItem = { text: string; kind: "apply" | "ask"; question?: string };
export type PresetReview = { errors: ReviewItem[]; suggestions: ReviewItem[]; writes: string[]; token?: string };
