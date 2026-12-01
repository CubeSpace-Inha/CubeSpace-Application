import type { Snapshot } from "@cubespace/protocol";
import { cubeView } from "./devices";

export type PadSummary = { linked: number; total: number; sensors: string; brightness: number };

// 패드 창의 값(명세 13.7절): 큐브 연결 n / 등록한 수, 광센서(모두 정상 또는 n개 고장), LED 밝기. 패드가 PC와 끊기면 0개 · 알 수 없음
export function padSummary(s: Snapshot): PadSummary {
  const up = s.pad.session === "up";
  const bad = s.pad.badSensors.length;
  return {
    linked: up ? s.cubes.filter((c) => !["lost", "unk"].includes(cubeView(s, c).kind)).length : 0, // 끊김 · 잠듦은 뺀다
    total: s.cubes.length,
    sensors: !up ? "알 수 없음" : bad === 0 ? "모두 정상" : `${bad}개 고장`,
    brightness: s.settings.prefs.padLed,
  };
}
