// 설정 파일: 기본 위치 ~/.cubespace/pad-usb.json (--config로 바꿈). 없으면 기본값.
// 예: { "vendorId": "303a", "tracker": { "onMv": 100, "offMv": 60 } }
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DEFAULTS, type TrackerOpts } from "./tracker";

export type Config = { vendorId: string; tracker: TrackerOpts };

export const DEFAULT_CONFIG_PATH = join(homedir(), ".cubespace", "pad-usb.json");
// Espressif USB VID. 펌웨어가 다른 VID를 쓰면 설정에서 바꾼다(미확인)
const DEFAULT_VENDOR_ID = "303a";

export function parseConfig(text: string): Config {
  const j = JSON.parse(text) as { vendorId?: unknown; tracker?: Record<string, unknown> };
  const tracker = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS) as (keyof TrackerOpts)[]) {
    const v = j.tracker?.[k];
    if (v === undefined) continue;
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`설정 tracker.${k}가 숫자가 아님`);
    tracker[k] = v;
  }
  if (j.vendorId !== undefined && typeof j.vendorId !== "string") throw new Error("설정 vendorId가 문자열이 아님");
  return { vendorId: j.vendorId ?? DEFAULT_VENDOR_ID, tracker };
}

export function loadConfig(path: string = DEFAULT_CONFIG_PATH): Config {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    // 기본 위치에 파일이 없는 것만 정상. 직접 준 경로가 없으면 오타이니 던진다
    if (path === DEFAULT_CONFIG_PATH && (e as NodeJS.ErrnoException).code === "ENOENT") return parseConfig("{}");
    throw e;
  }
  return parseConfig(text);
}
