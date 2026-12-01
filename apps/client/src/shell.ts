// 앱 main이 맡는 일(core를 거치지 않는다). preload가 window.cubeShell로 열고 화면이 쓴다.
export type ShellApi = {
  pickFolder(): Promise<string | null>; // OS 폴더 고르기. 그만두면 null
  openMain(path: "/home" | "/presets" | "/settings?group=ai"): Promise<void>; // 본 창을 앞으로 가져와 그 화면을 연다
  onGo(listener: (path: string) => void): () => void; // 본 창이 받는다
};
