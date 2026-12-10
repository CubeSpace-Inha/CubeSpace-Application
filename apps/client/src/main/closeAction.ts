import type { Prefs } from "@cubespace/protocol";

// 창 ✕를 눌렀을 때: 위젯으로 남기가 켜져 있으면 숨기기만 하고, 꺼져 있으면 위젯 메뉴 "종료"와 같은 길로 끝낸다.
// 아직 스냅샷을 못 받았으면(null) 숨기기만 한다.
export function closeAction(prefs: Prefs | null): "hide" | "quit" {
  return prefs && !prefs.tray ? "quit" : "hide";
}
