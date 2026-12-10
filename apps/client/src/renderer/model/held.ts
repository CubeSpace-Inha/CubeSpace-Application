import {
  settingLabel,
  windowAppPic,
  windowName,
  type Cube,
  type FrameId,
  type LedPic,
  type Snapshot,
} from "@cubespace/protocol";
import { ICON_ROWS, REG_ICONS, toPixels, type Pixels } from "../cube/led";
import { winOf } from "./cubeColor";
import { cubeView } from "./devices";

// 큐브가 맡은 것: 창 모드는 창, AI 모드는 지금 프리셋. icon은 도안 키(앱 이름 또는 cube/led.ts의 ICON_ROWS 키)

type FaceIcon = { icon: string | Pixels; pic?: LedPic };
export type Held = ({ title: string; sub: string } & FaceIcon) | null;

// 틀의 도안 키(프리셋 줄 · 맡은 것 줄의 작은 그림)
export const frameIcon = (frame: FrameId): string => (frame === "dev" ? "code" : "doc");

export function heldWindow(s: Snapshot, c: Cube): Held {
  const w = winOf(s, c);
  if (!w) return null;
  const pic = windowAppPic(s.led.apps, w, s.appIconCatalog);
  const icon = pic ? w.app : toPixels(Object.hasOwn(REG_ICONS, c.icon) ? REG_ICONS[c.icon] : ICON_ROWS.q);
  return { ...windowName(w), icon, pic: pic ?? undefined };
}

export function heldPreset(s: Snapshot, c: Cube): Held {
  const line = c.settings[c.current];
  const u = line && s.usages.find((x) => x.id === line.usage);
  return u && line ? { title: u.name, sub: settingLabel(u, line.stage), icon: frameIcon(u.frame) } : null;
}

export function faceOf(s: Snapshot, c: Cube): FaceIcon & { dim: boolean; brightness: number } {
  const { place } = cubeView(s, c);
  const dim = s.pad.session !== "up" || c.link !== "up";
  const brightness = dim ? 0.4 : { pad: 0.94, dock: 0.73, desk: 0.55 }[place];
  const held = c.mode === "ai" ? heldPreset(s, c) : heldWindow(s, c);
  if (held) return { icon: held.icon, pic: held.pic, dim, brightness };
  if (place === "pad") return { icon: "q", dim, brightness };
  if (place === "dock") return { icon: c.battPct === 100 ? "full" : "chg", dim, brightness };
  return { icon: "dot", dim, brightness };
}
