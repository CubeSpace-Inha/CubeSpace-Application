import { shell } from "electron";

// 계정 로그인 주소를 시스템 브라우저로 연다. https만 연다(file: · javascript: 같은 주소로 PC의 것을 열지 않게).
// 열지 못했거나 https가 아니면 false
export async function openLogin(url: string): Promise<boolean> {
  try {
    if (new URL(url).protocol !== "https:") return false;
    await shell.openExternal(url);
    return true;
  } catch {
    return false;
  }
}
