import type { ShellApi } from "../../shell";

// 개발용 미리보기(브라우저)에는 앱 main이 없으므로 대신하는 다리
export const fakeShell: ShellApi = {
  closeAiWindow: () => window.close(),
  openAiWindow: (slot) => {
    window.open(`?ai=${slot}`, "_blank");
    return Promise.resolve();
  },
  pickFolder: () => Promise.resolve("/Users/me/cube-space"),
  openMain: (path) => {
    location.href = path;
    return Promise.resolve();
  },
  openAccess: () => Promise.resolve(),
  // main shell.ts의 openLink와 같은 규칙: URL로 읽어 http · https만
  openLink: (url) => {
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") return Promise.resolve(false);
      window.open(u.href, "_blank", "noopener");
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  },
  openAiFile: () => Promise.resolve(),
  onGo: () => () => {},
};
