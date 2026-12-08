/* global chrome, OffscreenCanvas, createImageBitmap */
import { activeIcons, hex } from "./tabs.mjs";

const endpoint = "http://127.0.0.1:32148/v1/browser-icons";
const protocol = "application/vnd.cubespace.browser-icons.v1";
const alarm = "refresh-icons";
const browser = /\bEdg\//.test(navigator.userAgent) ? "Edge" : "Chrome";
const profile = (async () => {
  const saved = await chrome.storage.session.get("profile");
  if (saved.profile) return saved.profile;
  const id = crypto.randomUUID();
  await chrome.storage.session.set({ profile: id });
  return id;
})();

async function favicon(page) {
  const url = new URL(chrome.runtime.getURL("/_favicon/"));
  url.searchParams.set("pageUrl", page);
  url.searchParams.set("size", "16");
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return;
    const bitmap = await createImageBitmap(await response.blob());
    try {
      const ctx = new OffscreenCanvas(8, 8).getContext("2d");
      ctx.drawImage(bitmap, 0, 0, 8, 8);
      return hex(ctx.getImageData(0, 0, 8, 8).data);
    } finally {
      bitmap.close();
    }
  } catch {
    // 브라우저가 아직 아이콘을 캐시하지 않은 페이지는 도안 또는 앱 그림을 쓴다.
  }
}

let version = 0;
let sending = false;
async function refresh() {
  version++;
  if (sending) return;
  sending = true;
  try {
    let current;
    do {
      current = version;
      // 포트 충돌로 다른 프로그램이 응답하면 탭 정보를 보내지 않는다.
      const probe = await fetch(endpoint, {
        method: "GET",
        headers: { Accept: protocol },
        cache: "no-store",
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(3000),
      }).catch(() => null);
      if (probe?.status !== 204 || probe.headers.get("content-type") !== protocol || current !== version) continue;
      const active = await chrome.tabs.query({ active: true, windowType: "normal" });
      const tabs = await activeIcons(active, favicon);
      const report = { browser, profile: await profile, tabs };
      if (current !== version) continue;
      // core가 꺼져 있으면 다음 탭 변경이나 알람 때 현재 창만 다시 보낸다.
      await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(report),
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(3000),
      }).catch(() => {});
    } while (current !== version);
  } finally {
    sending = false;
  }
}

chrome.tabs.onActivated.addListener(refresh);
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (tab.active && ["url", "title", "favIconUrl", "status"].some((k) => k in change)) void refresh();
});
chrome.windows.onRemoved.addListener(refresh);
chrome.windows.onCreated.addListener(refresh);
chrome.tabs.onAttached.addListener(refresh);
chrome.tabs.onDetached.addListener(refresh);
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === alarm) void refresh();
});
void chrome.alarms.get(alarm).then((existing) => {
  if (!existing) return chrome.alarms.create(alarm, { periodInMinutes: 0.5 });
});
void refresh();
