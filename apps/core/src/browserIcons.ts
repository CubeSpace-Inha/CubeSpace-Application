import { createHash } from "node:crypto";
import { createServer } from "node:http";
import {
  BROWSER_ICON_MEDIA_TYPE,
  isBrowserIconReport,
  type BrowserIconReport,
  type BrowserTabIcon,
} from "@cubespace/protocol";

const PORT = 32148;
const ORIGIN = "chrome-extension://dbeaiddjpcilnhkkobapnlglmomgjbip";
const TTL_MS = 90_000;
const MAX_BODY = 48 * 1024;
type NativeWindow = { app: string; title: string };
type Profile = { report: BrowserIconReport; until: number };

function browserOf(app: string) {
  if (app === "Chrome" || app === "Google Chrome") return "Chrome";
  if (app === "Edge" || app === "Microsoft Edge") return "Edge";
  return null;
}

function titleForms(title: string, browser: BrowserIconReport["browser"]) {
  const clean = title.normalize("NFC").trim();
  const suffix = browser === "Chrome" ? / [-–—] Google Chrome$/i : / [-–—] Microsoft[\u200b\s]+Edge$/i;
  const stripped = clean.replace(suffix, "");
  const forms = [clean];
  if (stripped !== clean) {
    forms.push(stripped);
    const withoutProfile = stripped.replace(/ [-–—] (?:Personal|Work|개인|직장|(?:Profile|프로필) \d+)$/i, "");
    if (withoutProfile !== stripped) forms.push(withoutProfile);
    if (browser === "Edge") {
      const withoutCount = withoutProfile.replace(/ and \d+ more pages?$/i, "");
      if (withoutCount !== withoutProfile) forms.push(withoutCount);
    }
  }
  return forms;
}

export function browserIconReceiver(onChange: () => void) {
  const profiles = new Map<string, Profile>();
  const sweep = setInterval(() => {
    let changed = false;
    for (const [id, profile] of profiles) {
      if (profile.until <= Date.now()) {
        profiles.delete(id);
        changed = true;
      }
    }
    if (changed) onChange();
  }, 1_000).unref();

  function update(report: unknown) {
    if (!isBrowserIconReport(report)) return false;
    const id = `${report.browser}/${report.profile}`;
    const previous = profiles.get(id);
    if (report.tabs.length === 0) {
      if (profiles.delete(id)) onChange();
      return true;
    }
    if (!previous && profiles.size >= 32) return false;
    profiles.set(id, { report, until: Date.now() + TTL_MS });
    if (!previous || JSON.stringify(previous.report.tabs) !== JSON.stringify(report.tabs)) onChange();
    return true;
  }

  function resolve(app: string, title: string, windows: readonly NativeWindow[]) {
    const browser = browserOf(app);
    if (!profiles.size || !browser || !title) return null;
    const forms = titleForms(title, browser);
    const hashes = new Map(forms.map((s) => [createHash("sha256").update(s).digest("hex"), s]));
    let found: BrowserTabIcon | undefined;
    for (const { report, until } of profiles.values()) {
      if (report.browser !== browser || until <= Date.now()) continue;
      for (const tab of report.tabs) {
        if (!hashes.has(tab.titleHash)) continue;
        if (found) return null;
        found = tab;
      }
    }
    if (!found || (!found.site && !found.rgba)) return null;
    const match = hashes.get(found.titleHash)!;
    const native = windows.filter((w) => browserOf(w.app) === browser && titleForms(w.title, browser).includes(match));
    if (native.length !== 1) return null;
    return { ...(found.site && { site: found.site }), ...(found.rgba && { rgba: found.rgba }) };
  }

  const server = createServer({ maxHeaderSize: 4096, requestTimeout: 5000, headersTimeout: 5000 }, (req, res) => {
    const finish = (status: number) => {
      res.writeHead(status);
      res.end();
    };
    const port = req.socket.localPort;
    if (
      req.socket.remoteAddress !== "127.0.0.1" ||
      req.headers.host !== `127.0.0.1:${port}` ||
      req.headers.origin !== ORIGIN
    )
      return finish(403);
    if (req.url !== "/v1/browser-icons") return finish(404);
    res.setHeader("Access-Control-Allow-Origin", ORIGIN);
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      return finish(204);
    }
    if (req.method === "GET") {
      res.setHeader("Content-Type", BROWSER_ICON_MEDIA_TYPE);
      res.setHeader("Cache-Control", "no-store");
      return finish(204);
    }
    if (req.method !== "POST") return finish(405);
    if (req.headers["content-type"] !== "application/json") return finish(415);
    const length = Number(req.headers["content-length"]);
    if (!Number.isSafeInteger(length) || length <= 0) return finish(411);
    if (length > MAX_BODY) return finish(413);
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        finish(update(value) ? 204 : 400);
      } catch {
        finish(400);
      }
    });
    req.on("error", () => res.destroy());
  });
  server.maxConnections = 16;
  server.setTimeout(5000, (s) => s.destroy());
  function stop() {
    clearInterval(sweep);
    profiles.clear();
    server.close();
    server.closeAllConnections();
  }
  return { server, update, resolve, stop };
}

export function startBrowserIcons(onChange: () => void) {
  const receiver = browserIconReceiver(onChange);
  // 포트가 이미 쓰이는 경우 브라우저 확장 없이 평소의 앱 아이콘으로 동작한다.
  receiver.server.on("error", receiver.stop);
  receiver.server.listen(PORT, "127.0.0.1").unref();
  return { resolve: receiver.resolve, stop: receiver.stop };
}
