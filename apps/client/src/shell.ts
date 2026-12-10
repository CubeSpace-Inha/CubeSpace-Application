import type { Slot } from "@cubespace/protocol";

// 앱 main이 맡는 일(core를 거치지 않는다). preload가 window.cubeShell로 열고 화면이 쓴다.
export type ShellApi = {
  closeAiWindow(): void;
  openAiWindow(slot: Slot): Promise<void>; // 그 슬롯 큐브의 AI 창을 다시 연다(닫아 두었어도). 창이 없으면 아무 일도 없다
  pickFolder(): Promise<string | null>; // OS 폴더 고르기. 그만두면 null
  openMain(path: "/home" | "/presets" | "/settings?group=ai"): Promise<void>; // 본 창을 앞으로 가져와 그 화면을 연다
  openAccess(): Promise<void>; // macOS 시스템 설정의 손쉬운 사용 화면을 연다(다른 OS에서는 아무 일도 없다)
  openLink(url: string): Promise<boolean>; // 답 속 링크를 시스템 브라우저로 연다. http · https만, 아니면 false
  openAiFile(runId: string, path: string): Promise<void>; // 작업 파일을 OS 기본 앱으로 연다(Office는 폴더에서 보이기). core가 거절하면 그 이유로 거절
  onGo(listener: (path: string) => void): () => void; // 본 창이 받는다
};
