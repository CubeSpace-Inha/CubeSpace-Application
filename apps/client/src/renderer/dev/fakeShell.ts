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
  openLink: (url) => {
    const ok = /^https?:/i.test(url);
    if (ok) window.open(url, "_blank", "noopener");
    return Promise.resolve(ok);
  },
  openAiFile: () => Promise.resolve(),
  onGo: () => () => {},
};
