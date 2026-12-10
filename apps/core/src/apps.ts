// 실행 파일 ↔ 화면에 쓰는 프로그램 이름(client APP_ICONS 키). 표에 없으면 실행 파일 이름 그대로.
const EXE_APP: Record<string, string> = {
  "notepad.exe": "메모장",
  "mspaint.exe": "그림판",
  "explorer.exe": "파일 탐색기",
  "taskmgr.exe": "작업 관리자",
  "everything.exe": "Everything",
  "code.exe": "VS Code",
  "claude.exe": "Claude",
  "windowsterminal.exe": "Windows Terminal",
  "chrome.exe": "Chrome",
  "msedge.exe": "Edge",
  "discord.exe": "Discord",
  "slack.exe": "Slack",
  "spotify.exe": "Spotify",
  "notion.exe": "Notion",
  "excel.exe": "Excel",
  "winword.exe": "Word",
  "powerpnt.exe": "PowerPoint",
  "devenv.exe": "Visual Studio",
  "idea64.exe": "IntelliJ IDEA",
  "pycharm64.exe": "PyCharm",
  "studio64.exe": "Android Studio",
  "unity.exe": "Unity",
  "blender.exe": "Blender",
};

// Mac 번들 id(소문자). 이 Mac의 /Applications에서 확인한 것만 둔다. 없는 앱은 창 프로그램이 주는 app으로 보인다
const BUNDLE_APP: Record<string, string> = {
  "com.tinyspeck.slackmacgap": "Slack",
  "com.anthropic.claudefordesktop": "Claude",
  "com.google.chrome": "Chrome",
  "com.microsoft.vscode": "VS Code",
  "notion.id": "Notion",
  "com.microsoft.excel": "Excel",
  "com.microsoft.word": "Word",
  "com.microsoft.powerpoint": "PowerPoint",
  "com.hnc.discord": "Discord",
  "org.blenderfoundation.blender": "Blender",
};

export const appOf = (exe: string, app?: string) => {
  const key = exe.toLowerCase();
  if (Object.hasOwn(EXE_APP, key)) return EXE_APP[key]!;
  if (Object.hasOwn(BUNDLE_APP, key)) return BUNDLE_APP[key]!;
  return app || exe.replace(/\.exe$/i, ""); // 빈 이름도 없는 것으로 본다
};

// CUBE SPACE 앱 · 시뮬레이터 · 고르기 목록 창은 창 목록에 올리지 않는다. 개발 Electron과 설치판의 앱 식별자를 함께 쓴다.
export const SELF_EXES = ["electron.exe", "com.github.electron", "cubespace.exe", "org.cubespace.desktop"];
