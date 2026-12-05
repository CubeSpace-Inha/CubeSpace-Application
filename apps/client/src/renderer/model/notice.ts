import type { NoticeKind, Snapshot } from "@cubespace/protocol";

const TEXT: Record<NoticeKind, string> = {
  noWindows: "고를 창이 없어요",
  noSettings: "전환 목록이 비어 있어요",
  oneSetting: "프리셋이 하나뿐이에요",
  full4: "화면은 네 칸까지예요",
  cantMove: "옮길 수 없는 창이에요",
};

// 안 될 때 이유 한 줄. 알림이 없거나 그 큐브가 없으면 null
export function noticeText(s: Snapshot): string | null {
  const n = s.notice;
  const cube = n && s.cubes.find((c) => c.slot === n.slot);
  return n && cube ? `큐브 ${cube.name} · ${TEXT[n.kind]}` : null;
}
