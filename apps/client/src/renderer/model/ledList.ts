import { APP_ICON_KEY, PIC_CODE, type Snapshot } from "@cubespace/protocol";

// 앱 그림 목록: 기본 아이콘이 있는 앱 + 지금 창의 앱 + 그림을 넣어 둔 앱
export function appKeys(s: Snapshot): string[] {
  const all = new Set([...Object.keys(APP_ICON_KEY), ...s.windows.map((w) => w.app), ...Object.keys(s.led.apps)]);
  return [...all].sort((a, b) => a.localeCompare(b, "ko"));
}

// 장면 하나를 큐브에 올리는 진행 글. 올릴 것이 없거나 모두 ok면 null
export function syncText(s: Snapshot, scene: number): string | null {
  const rows = s.ledSync.filter((r) => r.scene === scene);
  const failed = rows.filter((r) => r.state === "failed");
  if (failed.length) {
    if (failed.some((r) => r.code === PIC_CODE.unsupported)) return "패드 펌웨어가 그림을 받지 못해요";
    const names = failed.map((r) => s.cubes.find((c) => c.mac4 === r.cubeId || c.name === r.cubeId)?.name ?? r.cubeId);
    return `큐브 ${names.join(", ")} 올리기 실패`;
  }
  const sending = rows.filter((r) => r.state === "sending").length;
  return sending ? `큐브 ${sending}개에 올리는 중` : null;
}
