import { APP_ICONS } from "./appIcons";

export const BROWSER_ICON_MEDIA_TYPE = "application/vnd.cubespace.browser-icons.v1";

// 확장 → core. 같은 제목의 창 수도 알아야 하므로 그림이 없는 일반 웹 탭도 보낸다.
export type BrowserTabIcon = { titleHash: string; site?: string; rgba?: string };
export type BrowserIconReport = {
  browser: "Chrome" | "Edge";
  profile: string;
  tabs: BrowserTabIcon[];
};

const record = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const only = (x: Record<string, unknown>, keys: string[]) => Object.keys(x).every((k) => keys.includes(k));

function validTab(tab: unknown): tab is BrowserTabIcon {
  return (
    record(tab) &&
    only(tab, ["titleHash", "site", "rgba"]) &&
    typeof tab.titleHash === "string" &&
    /^[a-f0-9]{64}$/.test(tab.titleHash) &&
    (tab.site === undefined || (typeof tab.site === "string" && Object.hasOwn(APP_ICONS, tab.site))) &&
    (tab.rgba === undefined || (typeof tab.rgba === "string" && /^[a-f0-9]{512}$/.test(tab.rgba)))
  );
}

export function isBrowserIconReport(x: unknown): x is BrowserIconReport {
  return (
    record(x) &&
    only(x, ["browser", "profile", "tabs"]) &&
    (x.browser === "Chrome" || x.browser === "Edge") &&
    typeof x.profile === "string" &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x.profile) &&
    Array.isArray(x.tabs) &&
    x.tabs.length <= 64 &&
    x.tabs.every(validTab)
  );
}
