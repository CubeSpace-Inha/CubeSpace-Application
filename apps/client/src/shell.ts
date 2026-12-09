// 앱 main이 맡는 일(core를 거치지 않는다). preload가 window.cubeShell로 열고 화면이 쓴다.
export type ShellApi = {
  closeAiWindow(): void;
  pickFolder(): Promise<string | null>; // OS 폴더 고르기. 그만두면 null
  openMain(path: "/home" | "/presets" | "/settings?group=ai"): Promise<void>; // 본 창을 앞으로 가져와 그 화면을 연다
  openAccess(): Promise<void>; // macOS 시스템 설정의 손쉬운 사용 화면을 연다(다른 OS에서는 아무 일도 없다)
  onGo(listener: (path: string) => void): () => void; // 본 창이 받는다
};
